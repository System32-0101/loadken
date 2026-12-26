import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };

// Runs the built file with Node, because users run it through npx without Bun.
let dir: string;
let project: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "loadken-cli-"));
  project = join(dir, "project");
  await Bun.write(join(dir, "package.json"), '{"type":"module"}');
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "../src/main.ts")],
    target: "node",
    outdir: dir,
  });
  expect(build.success).toBe(true);

  const skill = (name: string, description: string) =>
    Bun.write(
      join(dir, "home/.agents/skills", name, "SKILL.md"),
      `---\nname: ${name}\ndescription: >\n  ${description}\n---\n`,
    );
  await skill("react-forms", "Build React forms");
  await skill("vue-forms", "Build Vue forms");
  await skill("broken", '"unclosed');
  await Bun.write(join(project, "package.json"), '{"dependencies":{"react":"^19"}}');
});

afterAll(() => rm(dir, { recursive: true, force: true }));

/** Keeps the tests away from the settings of whoever runs them. */
const sandbox = () => ({
  ...process.env,
  HOME: join(dir, "home"),
  USERPROFILE: join(dir, "home"),
  CODEX_HOME: "",
  // No test asks npm for a new version, unless it says so.
  LOADKEN_NO_UPDATE_CHECK: "1",
});

function loadken(args: string[], input?: object, cwd = dir, env: Record<string, string> = {}) {
  const run = Bun.spawnSync(["node", join(dir, "main.js"), ...args], {
    cwd,
    env: { ...sandbox(), ...env },
    stdin: Buffer.from(JSON.stringify(input ?? {})),
  });
  return {
    code: run.exitCode,
    stdout: run.stdout.toString().trim(),
    stderr: run.stderr.toString(),
  };
}

const hook = (prompt: string) => loadken(["hook"], { prompt, cwd: project });
const context = (prompt: string): string =>
  JSON.parse(hook(prompt).stdout).hookSpecificOutput.additionalContext;

test("prints its version under Node", () => {
  expect(loadken(["--version"])).toMatchObject({ code: 0, stdout: pkg.version });
});

test("rejects unknown options and commands", () => {
  expect(loadken(["--nope"]).code).toBe(1);
  expect(loadken(["nope"]).code).toBe(1);
});

test("recommends installed skills that fit the project", () => {
  const text = context("Haz el formulario de contacto");
  expect(text).toContain("react-forms");
  expect(text).not.toContain("vue-forms");
});

test("first tells the agent what it read: the project, the task and where", () => {
  expect(context("Write a test for the contact form").split("\n")[0]).toBe(
    "Loadken: this is a react, javascript project, and the request is about testing in the frontend.",
  );
});

test("shows the user which skills it brought, and asks the agent to sign its question", () => {
  const output = JSON.parse(hook("Haz el formulario de contacto").stdout);
  expect(output.systemMessage).toBe("Loadken · react-forms · loadken.dmrstudio.dev");
  expect(output.hookSpecificOutput.additionalContext).toContain('header "Loadken"');
});

test("says nothing when no skill fits", () => {
  expect(hook("Gracias")).toMatchObject({ code: 0, stdout: "" });
});

test("asks by default, and loadken.json lets the agent choose", async () => {
  const config = join(project, "loadken.json");
  expect(context("Add a form")).toContain("ask the user");

  await Bun.write(config, '{ "ask": false }');
  expect(context("Add a form")).not.toContain("ask the user");

  await Bun.write(config, "{ ask");
  expect(hook("Add a form")).toMatchObject({
    code: 1,
    stderr: expect.stringContaining("loadken.json"),
  });
  await rm(config);
});

test("reads files and input saved with a byte order mark, as Windows PowerShell 5.1 does", async () => {
  const bom = join(dir, "bom-project");
  await Bun.write(join(bom, "package.json"), '\uFEFF{"dependencies":{"react":"^19"}}');
  await Bun.write(join(bom, "loadken.json"), '\uFEFF{ "ask": false }');
  const run = Bun.spawnSync(["node", join(dir, "main.js"), "hook"], {
    cwd: bom,
    env: sandbox(),
    stdin: Buffer.from(`\uFEFF${JSON.stringify({ prompt: "Add a form", cwd: bom })}`),
  });
  expect(run.exitCode).toBe(0);
  const text = JSON.parse(run.stdout.toString()).hookSpecificOutput.additionalContext;
  expect(text).toContain("react-forms");
  expect(text).not.toContain("ask the user");
});

test("sources limits where suggestions come from", async () => {
  const config = join(project, "loadken.json");
  // skills.sh is searched only when the user chooses it.
  expect(context("Add a form")).toContain("react-forms");
  expect(context("Add a form")).not.toContain("search");
  await Bun.write(config, '{ "sources": ["computer", "skills.sh"] }');
  expect(context("Add a form")).toContain("search");

  // react-forms is installed on the computer, not in the project.
  await Bun.write(config, '{ "sources": ["project"] }');
  expect(hook("Add a form")).toMatchObject({ code: 0, stdout: "" });

  await Bun.write(config, '{ "sources": ["computer"] }');
  expect(context("Add a form")).toContain("react-forms");
  expect(context("Add a form")).not.toContain("search");

  await Bun.write(config, '{ "sources": ["skill.sh"] }');
  expect(hook("Add a form")).toMatchObject({
    code: 1,
    stderr: expect.stringContaining("skill.sh"),
  });
  await rm(config);
});

test("skills the user always wants come with any prompt and are not suggested again", async () => {
  const config = join(dir, "home/.loadken.json");
  await Bun.write(config, '{ "always": ["react-forms"] }');

  expect(context("Gracias")).toContain("wants these skills in every request");
  expect(context("Add a form").match(/- react-forms/g)).toHaveLength(1);
  await rm(config);
});

test("each session opens with the always-on skills' instructions, and names the missing ones", async () => {
  const config = join(dir, "home/.loadken.json");
  const start = () =>
    JSON.parse(loadken(["hook"], { hook_event_name: "SessionStart", cwd: project }).stdout);
  await Bun.write(config, '{ "always": ["react-forms", "loadken"] }');

  const output = start();
  const text: string = output.hookSpecificOutput.additionalContext;
  expect(output.hookSpecificOutput.hookEventName).toBe("SessionStart");
  expect(text).toContain('<skill name="react-forms"');
  // The body, without the frontmatter.
  expect(text).not.toContain("description:");
  expect(output.systemMessage).toContain("Loadken · always: react-forms");
  expect(output.systemMessage).toContain("loadken is set to always, but no installed skill");

  // A resumed or forked session already has them: the agent replays its transcript.
  for (const source of ["resume", "fork"]) {
    const input = { hook_event_name: "SessionStart", source, cwd: project };
    expect(loadken(["hook"], input).stdout).toBe("");
  }
  for (const source of ["startup", "clear", "compact"]) {
    const input = { hook_event_name: "SessionStart", source, cwd: project };
    expect(loadken(["hook"], input).stdout).toContain('<skill name=\\"react-forms\\"');
  }

  await rm(config);
  expect(loadken(["hook"], { hook_event_name: "SessionStart", cwd: project }).stdout).toBe("");
});

test("essentials come first with requests, not with a thanks, and are not suggested again", async () => {
  const config = join(dir, "home/.loadken.json");
  await Bun.write(config, '{ "essentials": ["vue-forms"] }');

  // The session start describes them once.
  const start = JSON.parse(
    loadken(["hook"], { hook_event_name: "SessionStart", cwd: project }).stdout,
  );
  expect(start.hookSpecificOutput.additionalContext).toContain("- vue-forms: Build Vue forms");

  const text = context("Add a form to the signup page");
  expect(text).toContain("essential skills the user chose");
  expect(text).not.toContain("Build Vue forms");
  expect(text.indexOf("- vue-forms")).toBeLessThan(text.indexOf("installed skills that fit"));
  expect(text.match(/- vue-forms/g)).toHaveLength(1);
  expect(hook("Gracias").stdout).not.toContain("vue-forms");
  await rm(config);
});

test("asks about the everAsk skills in every request, not with a thanks", async () => {
  const user = join(dir, "home/.loadken.json");
  const config = join(project, "loadken.json");
  await Bun.write(user, '{ "everAsk": ["vue-forms", "graphify"] }');

  const start = JSON.parse(
    loadken(["hook"], { hook_event_name: "SessionStart", cwd: project }).stdout,
  );
  expect(start.hookSpecificOutput.additionalContext).toContain("- vue-forms: Build Vue forms");
  expect(start.systemMessage).toBe(
    "Loadken: graphify is set to everAsk, but no installed skill has that name. Check loadken.json and ~/.loadken.json.",
  );

  for (const ask of [true, false]) {
    await Bun.write(config, JSON.stringify({ ask }));
    const output = JSON.parse(hook("Add a form to the signup page").stdout);
    const text: string = output.hookSpecificOutput.additionalContext;
    expect(text).toContain("- vue-forms (");
    expect(text).toContain("Don't ask again this session");
    // One question: with ask off, the agent chooses among the suggested skills.
    expect(text.match(/your first step is to ask/g)).toHaveLength(1);
    expect(text.includes("read its file before you start")).toBe(!ask);
    expect(output.systemMessage).toBe("Loadken · react-forms · loadken.dmrstudio.dev");
    // A request nothing else fits.
    expect(context("Explain this repository")).toContain("- vue-forms (");
    for (const prompt of ["Gracias", "sigue"]) expect(hook(prompt).stdout).toBe("");
  }

  // Two words with no task are no request, but Loadken's question can always be stopped.
  const caveman = join(project, ".agents/skills/caveman");
  await Bun.write(
    join(caveman, "SKILL.md"),
    "---\nname: caveman\ndescription: Talk like a caveman\n---\n",
  );
  const short = context("talk caveman");
  expect(short).toContain("- caveman: ");
  expect(short).toContain("Don't ask again this session");
  await rm(caveman, { recursive: true });

  // Neither suggested nor asked about twice.
  await Bun.write(config, '{ "everAsk": ["react-forms"] }');
  expect(context("Add a form").match(/- react-forms/g)).toHaveLength(1);
  await rm(config);
  await rm(user);
});

test("a session with an agent uses its skill set, and tells the user", async () => {
  const config = join(project, "loadken.json");
  await Bun.write(
    config,
    JSON.stringify({
      always: ["react-forms"],
      skillSets: { backend: { ask: false, everAsk: ["react-forms"] }, "docs:writer": {} },
    }),
  );
  const run = (input: object) =>
    JSON.parse(loadken(["hook"], { cwd: project, source: "startup", ...input }).stdout);
  const start = (agent: object) => run({ hook_event_name: "SessionStart", ...agent });

  const backend = start({ agent_type: "backend" });
  expect(backend.systemMessage).toBe("Loadken · skill set: backend · loadken.dmrstudio.dev");
  expect(backend.hookSpecificOutput.additionalContext).toContain("ever-ask skills");
  expect(backend.hookSpecificOutput.additionalContext).not.toContain("<skill");
  const prompt = run({ prompt: "Add a form", agent_type: "backend" });
  expect(prompt.hookSpecificOutput.additionalContext).toContain("Don't ask again this session");

  expect(start({ agent_type: "docs:writer" }).systemMessage).toBe(
    "Loadken · skill set: docs:writer · always: react-forms · loadken.dmrstudio.dev",
  );
  for (const agent of [{}, { agent_type: "other" }]) {
    const general = start(agent);
    expect(general.systemMessage).toBe("Loadken · always: react-forms · loadken.dmrstudio.dev");
    expect(general.hookSpecificOutput.additionalContext).toContain('<skill name="react-forms"');
  }
  await rm(config);
});

test("a subagent gets the skills of its skill set, without questions, and any other nothing", async () => {
  const config = join(project, "loadken.json");
  await Bun.write(
    config,
    JSON.stringify({
      sources: ["computer", "skills.sh"],
      always: ["react-forms"],
      skillSets: { backend: { everAsk: ["vue-forms"] } },
    }),
  );
  const run = (input: object) =>
    loadken(["hook"], { cwd: project, agent_id: "a1", ...input }).stdout;
  const start = { hook_event_name: "SubagentStart" };
  const prompt = { hook_event_name: "UserPromptSubmit", prompt: "Add a form to the signup page" };

  for (const agent_type of ["Explore", ""]) {
    expect(run({ ...start, agent_type })).toBe("");
    expect(run({ ...prompt, agent_type })).toBe("");
  }

  const output = JSON.parse(run({ ...start, agent_type: "backend" }));
  expect(output.hookSpecificOutput.hookEventName).toBe("SubagentStart");
  expect(output.systemMessage).toContain("skill set: backend · always: react-forms");
  const text: string = output.hookSpecificOutput.additionalContext;
  expect(text).toContain('<skill name="react-forms"');
  expect(text).toContain("You can't ask the user");
  expect(text).toMatch(/- vue-forms: Build Vue forms \(.+SKILL\.md\)/);

  const { additionalContext } = JSON.parse(
    run({ ...prompt, agent_type: "backend" }),
  ).hookSpecificOutput;
  expect(additionalContext).toContain("- vue-forms (");
  expect(additionalContext).toContain("read its file before you start");
  expect(additionalContext).not.toContain("your first step is to ask");
  expect(additionalContext).not.toContain("search");
  await rm(config);
});

test("a subagent in a project of which only the language is known hears of no list it lacks", async () => {
  const python = join(dir, "python-subagent");
  await Bun.write(join(python, "pyproject.toml"), '[project]\nname = "api"\n');
  await Bun.write(join(python, "loadken.json"), '{ "skillSets": { "backend": {} } }');
  const prompt = { cwd: python, prompt: "Add an endpoint to cancel an order" };
  expect(loadken(["hook"], prompt).stdout).toContain("listed at the start of the session");
  const subagent = { ...prompt, agent_id: "a1", agent_type: "backend" };
  expect(loadken(["hook"], subagent).stdout).toBe("");
});

test("knowing only the project's language, it lets the agent choose among the skills that fit", async () => {
  const python = join(dir, "python-project");
  await Bun.write(join(python, "pyproject.toml"), '[project]\nname = "api"\n');
  const skill = (name: string, description: string) =>
    Bun.write(
      join(python, ".claude/skills", name, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${description}\n---\n`,
    );
  await skill("django-patterns", "Django architecture patterns");
  await skill("golang-testing", "Table-driven Golang tests");
  const run = (input: object) => loadken(["hook"], { cwd: python, ...input }).stdout;

  const start = JSON.parse(run({ hook_event_name: "SessionStart", source: "startup" }));
  const listed: string = start.hookSpecificOutput.additionalContext;
  expect(listed).toContain("Loadken knows only its language");
  expect(listed).toContain("- django-patterns: Django architecture patterns");
  expect(listed).toContain(
    "made for another stack than this project's, so probably no help here: golang-testing",
  );

  const text: string = JSON.parse(run({ prompt: "Add an endpoint to cancel an order" }))
    .hookSpecificOutput.additionalContext;
  expect(text).toContain("knows only this project's language");
  expect(text).toContain("your first step is to ask the user");
  expect(text).not.toContain("- django-patterns");
  // A thanks is no request.
  expect(run({ prompt: "Gracias" })).not.toContain("knows only");

  // With no language known, nothing would be left out: the ranking stays.
  // Apart from the test's folder, whose package.json and Python project it would find.
  const empty = await mkdtemp(join(tmpdir(), "loadken-empty-"));
  await Bun.write(
    join(empty, ".claude/skills/django-patterns/SKILL.md"),
    "---\nname: django-patterns\ndescription: Django architecture patterns\n---\n",
  );
  const inEmpty = (input: object) => loadken(["hook"], { cwd: empty, ...input }).stdout;
  expect(inEmpty({ hook_event_name: "SessionStart", source: "startup" })).not.toContain(
    "knows only",
  );
  expect(inEmpty({ prompt: "Add an endpoint to cancel an order" })).not.toContain("knows only");
  await rm(empty, { recursive: true, force: true });
});

test("moves a project set up with Kynter, its old name, to Loadken", async () => {
  const old = join(dir, "kynter-project");
  const settings = join(old, ".claude/settings.local.json");
  const own = { hooks: [{ type: "command", command: "echo mine" }] };
  const kynter = { hooks: [{ type: "command", command: 'node "/home/.kynter/kynter.mjs" hook' }] };
  await Bun.write(settings, JSON.stringify({ hooks: { UserPromptSubmit: [own, kynter] } }));
  await Bun.write(join(old, "kynter.json"), '{"ask":false}');

  const run = loadken([], undefined, old);
  expect(run.code).toBe(0);
  expect(run.stdout).toContain("is now Loadken");
  expect(run.stdout).toContain("the agent chooses");

  const groups = (await Bun.file(settings).json()).hooks.UserPromptSubmit;
  expect(groups).toHaveLength(2);
  const [mine, ours] = groups;
  expect(mine).toEqual(own);
  expect(ours.hooks[0].command).toMatch(/loadken\.mjs" hook$/);
  expect(await Bun.file(join(old, "kynter.json")).exists()).toBe(false);
  expect(await Bun.file(join(old, "loadken.json")).json()).toEqual({ ask: false });
});

test("announces a newer version in a box once a day, and in one line in the other sessions", async () => {
  const cache = join(dir, "home/.loadken/update.json");
  const run = (input: object, env = {}) =>
    loadken(["hook"], { cwd: project, ...input }, dir, { LOADKEN_NO_UPDATE_CHECK: "", ...env })
      .stdout;
  const start = (env = {}) => run({ hook_event_name: "SessionStart" }, env);
  const newer = { checkedAt: Date.now(), latest: "0.1.0-alpha.99" };
  await Bun.write(cache, JSON.stringify(newer));

  // A subagent neither shows it nor uses up the day's announcement, with a skill set or without.
  const config = join(project, "loadken.json");
  await Bun.write(config, '{ "skillSets": { "backend": { "always": ["react-forms"] } } }');
  for (const agent_type of ["backend", "Explore"]) {
    const subagent = { agent_id: "a1", agent_type };
    const said =
      run({ ...subagent, hook_event_name: "SubagentStart" }) +
      run({ ...subagent, prompt: "Haz el formulario de contacto" });
    expect(said.includes("react-forms")).toBe(agent_type === "backend");
    expect(said).not.toContain("is out");
  }
  expect(await Bun.file(cache).json()).toEqual(newer);
  await rm(config);

  // Turned off, or in a resumed session, it neither shows nor counts as shown.
  expect(start({ LOADKEN_NO_UPDATE_CHECK: "1" })).toBe("");
  expect(run({ hook_event_name: "SessionStart", source: "resume" })).toBe("");

  const first = JSON.parse(start());
  expect(first.systemMessage).toContain("│  Loadken 0.1.0-alpha.99 is out · you have");
  expect(first.systemMessage).toContain("npx loadken@alpha");
  expect(first.hookSpecificOutput.additionalContext).toContain("Start your next answer");
  // What npm said is kept.
  expect(await Bun.file(cache).json()).toMatchObject(newer);

  expect(JSON.parse(start())).toEqual({
    systemMessage: `Loadken 0.1.0-alpha.99 is out (you have ${pkg.version}). Update: npx loadken@alpha`,
  });
  expect(run({ prompt: "Gracias" })).toBe("");

  // The next day, in a session left open: with the first prompt, and only that one.
  const yesterday = Date.now() - 25 * 60 * 60 * 1000;
  await Bun.write(cache, JSON.stringify({ ...newer, announcedAt: yesterday }));
  const prompt = JSON.parse(run({ prompt: "Haz el formulario de contacto" }));
  expect(prompt.systemMessage).toContain("│  Loadken 0.1.0-alpha.99 is out");
  expect(prompt.systemMessage).toEndWith("Loadken · react-forms · loadken.dmrstudio.dev");
  expect(prompt.hookSpecificOutput.additionalContext).toContain("Start your next answer");
  expect(prompt.hookSpecificOutput.additionalContext).toContain("- react-forms");
  expect(run({ prompt: "Haz el formulario de contacto" })).not.toContain("is out");

  // Up to date: nothing.
  await Bun.write(cache, JSON.stringify({ checkedAt: Date.now(), latest: pkg.version }));
  expect(start()).toBe("");
  await rm(cache);
});

test("a project connected by an older Loadken gets the current hooks", async () => {
  const ours = { hooks: [{ type: "command", command: 'node "/home/.loadken/loadken.mjs" hook' }] };
  const session = { matcher: "startup|clear|compact", ...ours };
  const mine = { hooks: [{ type: "command", command: "echo mine" }] };
  // Before 0.1.0-alpha.7 no session hook; with it, one that also ran on resumed sessions. Before
  // 0.1.0-alpha.13 no subagent hook, and the user may have one.
  for (const [name, before] of [
    ["older-project", { UserPromptSubmit: [ours] }],
    ["alpha7-project", { UserPromptSubmit: [ours], SessionStart: [ours] }],
    ["alpha12-project", { UserPromptSubmit: [ours], SessionStart: [session] }],
    [
      "own-subagent-hook",
      { UserPromptSubmit: [ours], SessionStart: [session], SubagentStart: [mine] },
    ],
  ] as const) {
    const settings = join(dir, name, ".codex/hooks.json");
    await Bun.write(settings, JSON.stringify({ hooks: before }));

    const run = loadken([], undefined, join(dir, name));
    expect(run.code).toBe(0);
    expect(run.stdout).toContain("Updated");
    expect(run.stdout).toContain("/hooks");
    const { hooks } = await Bun.file(settings).json();
    expect(hooks.UserPromptSubmit).toHaveLength(1);
    expect(hooks.SessionStart).toEqual([
      { matcher: "startup|clear|compact", hooks: [expect.objectContaining({ timeout: 5 })] },
    ]);
    // For every subagent: no matcher.
    expect(hooks.SubagentStart).toEqual([
      ...("SubagentStart" in before ? [mine] : []),
      { hooks: [expect.objectContaining({ timeout: 5 })] },
    ]);
    // Once current, it is left alone.
    expect(loadken([], undefined, join(dir, name)).stdout).not.toContain("Updated");
  }
});

test("a half-written group or a broken file of the user's doesn't stop a project's setup", async () => {
  const folder = join(dir, "half-written");
  const settings = join(folder, ".claude/settings.local.json");
  await Bun.write(settings, '{ "hooks": { "SubagentStart": [{ "matcher": "Explore" }] } }');
  const user = join(dir, "home/.claude/settings.json");
  const connect = () => loadken(["--agents", "claude-code"], undefined, folder);
  expect(connect()).toMatchObject({ code: 0, stderr: "" });
  await Bun.write(user, "{ hooks");
  expect(connect()).toMatchObject({ code: 0, stderr: "" });
  const { hooks } = await Bun.file(settings).json();
  expect(hooks.SubagentStart).toHaveLength(2);
  expect(await Bun.file(user).text()).toBe("{ hooks");
  await rm(user);
});

test("hooks for all projects from before 0.1.0-alpha.13 get the start of subagents", async () => {
  const folder = join(dir, "global-outdated");
  await Bun.write(join(folder, "package.json"), "{}");
  const own = { matcher: "Explore", hooks: [{ type: "command", command: "echo mine" }] };
  for (const [file, args] of [
    [".claude/settings.json", "hook --global"],
    [".codex/hooks.json", "hook --agent codex --global"],
  ] as const) {
    const user = join(dir, "home", file);
    const command = `node "/home/.loadken/loadken.mjs" ${args}`;
    const ours = { hooks: [{ type: "command", command, timeout: 5 }] };
    await Bun.write(
      user,
      JSON.stringify({
        hooks: {
          UserPromptSubmit: [ours],
          SessionStart: [{ matcher: "startup|clear|compact", ...ours }],
          SubagentStart: [own],
        },
      }),
    );
    const run = loadken([], undefined, folder);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain(`~/${file}`);
    const { hooks } = await Bun.file(user).json();
    expect(hooks.SubagentStart).toHaveLength(2);
    expect(hooks.SubagentStart[0]).toEqual(own);
    expect(hooks.SubagentStart[1].matcher).toBeUndefined();
    expect(hooks.SubagentStart[1].hooks[0].command).toEndWith(` ${args}`);
    expect(loadken([], undefined, folder).stdout).not.toContain("Updated");

    // Off: the user's own stays.
    expect(loadken(["--agents", "", "--global"], undefined, folder).code).toBe(0);
    expect((await Bun.file(user).json()).hooks.SubagentStart).toEqual([own]);
    await rm(user);
  }
});

test("connects Antigravity: its own entry in .agents/hooks.json, and its contract", async () => {
  const folder = join(dir, "antigravity-project");
  const settings = join(folder, ".agents/hooks.json");
  await Bun.write(join(folder, "package.json"), '{"dependencies":{"react":"^19"}}');
  const mine = { PostToolUse: [{ matcher: "run_command", hooks: [{ command: "node lint.js" }] }] };
  await Bun.write(settings, JSON.stringify({ "my-linter": mine }));

  const run = loadken(["--agents", "antigravity"], undefined, folder);
  expect(run.code).toBe(0);
  expect(run.stdout).toContain("Antigravity loads hooks without asking");
  const file = await Bun.file(settings).json();
  expect(file["my-linter"]).toEqual(mine);
  const handler = {
    type: "command",
    command: expect.stringMatching(/loadken\.mjs" hook --agent antigravity$/),
    timeout: 5,
  };
  expect(file.loadken).toEqual({ SessionStart: [handler], PreInvocation: [handler] });
  // Once connected, it is left alone.
  expect(loadken([], undefined, folder).stdout).toContain(" Antigravity ");
  expect(loadken([], undefined, folder).stdout).not.toContain("Updated");

  const prompt = (invocationNum: number) =>
    loadken(["hook", "--agent", "antigravity"], {
      hookEventName: "PreInvocation",
      lastUserInput: "Haz el formulario de contacto",
      cwd: folder,
      conversationId: "c1",
      invocationNum,
    });
  const output = JSON.parse(prompt(0).stdout);
  expect(Object.keys(output)).toEqual(["injectSteps"]);
  expect(output.injectSteps[0].systemMessage.systemMessage).toContain("react-forms");
  expect(prompt(1)).toMatchObject({ code: 0, stdout: "{}" });

  // Off again: only its entry goes.
  expect(loadken(["--agents", "claude-code"], undefined, folder).code).toBe(0);
  expect(await Bun.file(settings).json()).toEqual({ "my-linter": mine });
});

test("connects once for all projects, and gives way to a project's own hooks", async () => {
  const folder = join(dir, "global-project");
  await Bun.write(join(folder, "package.json"), '{"dependencies":{"react":"^19"}}');
  const user = join(dir, "home/.claude/settings.json");
  const antigravity = join(dir, "home/.gemini/config/hooks.json");
  await Bun.write(user, JSON.stringify({ model: "opus" }));

  const run = loadken(["--agents", "claude-code,antigravity", "--global"], undefined, folder);
  expect(run.code).toBe(0);
  expect(run.stdout).toContain("~/.claude/settings.json");
  expect(run.stdout).toContain("in any project");
  const settings = await Bun.file(user).json();
  expect(settings.model).toBe("opus");
  expect(settings.hooks.UserPromptSubmit[0].hooks[0].command).toMatch(
    /loadken\.mjs" hook --global$/,
  );
  expect(settings.hooks.SessionStart[0].matcher).toBe("startup|clear|compact");
  expect((await Bun.file(antigravity).json()).loadken.PreInvocation[0].command).toMatch(
    /hook --agent antigravity --global$/,
  );
  // Nothing goes in the project.
  expect(await Bun.file(join(folder, ".claude/settings.local.json")).exists()).toBe(false);

  // Any project now shows it as set up.
  const status = loadken([], undefined, folder).stdout;
  expect(status).toContain("(all your projects)");
  expect(status).not.toContain("Claude Code (off)");

  const global = (prompt: string) => loadken(["hook", "--global"], { prompt, cwd: folder }).stdout;
  expect(global("Haz el formulario de contacto")).toContain("react-forms");

  // Connected on its own too: the agent runs both hooks, and only the project's speaks.
  expect(loadken(["--agents", "claude-code"], undefined, folder).code).toBe(0);
  expect(global("Haz el formulario de contacto")).toBe("");
  expect(loadken(["hook"], { prompt: "Haz el formulario", cwd: folder }).stdout).toContain(
    "react-forms",
  );

  // Off for all projects: only Loadken's hooks go.
  expect(loadken(["--agents", "", "--global"], undefined, folder).code).toBe(0);
  const after = await Bun.file(user).json();
  expect(after.model).toBe("opus");
  expect(after.hooks.UserPromptSubmit).toEqual([]);
  expect(await Bun.file(antigravity).json()).toEqual({});
  await rm(user);
  await rm(antigravity);
  expect(loadken(["--global"], undefined, folder).code).toBe(1);
});

test("Codex's hooks for all projects give way to its own hooks, not to Claude Code's", async () => {
  const user = join(dir, "home/.codex/hooks.json");
  const both = join(dir, "codex-both");
  const claudeOnly = join(dir, "codex-claude-only");
  for (const folder of [both, claudeOnly]) {
    await Bun.write(join(folder, "package.json"), '{"dependencies":{"react":"^19"}}');
  }
  expect(loadken(["--agents", "codex", "--global"], undefined, both).code).toBe(0);
  expect(loadken(["--agents", "codex"], undefined, both).code).toBe(0);
  expect(loadken(["--agents", "claude-code"], undefined, claudeOnly).code).toBe(0);

  const commandIn = async (path: string) =>
    (await Bun.file(path).json()).hooks.UserPromptSubmit[0].hooks[0].command as string;
  // The project's command stays as it was: Codex asks to approve a hook again when it changes.
  expect(await commandIn(join(both, ".codex/hooks.json"))).toMatch(/loadken\.mjs" hook$/);
  // The arguments Codex would run Loadken with.
  const args = (await commandIn(user)).split('" ')[1]?.split(" ") ?? [];
  const run = (cwd: string, event: object) => loadken(args, { ...event, cwd }).stdout;
  const prompt = { hook_event_name: "UserPromptSubmit", prompt: "Haz el formulario de contacto" };
  expect(run(both, prompt)).toBe("");
  expect(run(both, { hook_event_name: "SessionStart", source: "startup" })).toBe("");
  expect(run(claudeOnly, prompt)).toContain("react-forms");

  // Off for all projects: Loadken knows its own command.
  expect(loadken(["--agents", "", "--global"], undefined, both).code).toBe(0);
  expect((await Bun.file(user).json()).hooks).toEqual({
    UserPromptSubmit: [],
    SessionStart: [],
    SubagentStart: [],
  });
  await rm(user);
});

test("Codex's hooks for all projects from before 0.1.0-alpha.11 are corrected once", async () => {
  const user = join(dir, "home/.codex/hooks.json");
  const own = { hooks: [{ type: "command", command: "echo mine" }] };
  const old = {
    hooks: [{ type: "command", command: 'node "/home/.loadken/loadken.mjs" hook --global' }],
  };
  await Bun.write(
    user,
    JSON.stringify({
      hooks: {
        UserPromptSubmit: [own, old],
        SessionStart: [{ matcher: "startup|clear|compact", ...old }],
      },
    }),
  );
  const run = loadken([], undefined, join(dir, "codex-both"));
  expect(run.code).toBe(0);
  expect(run.stdout).toContain("Updated");
  expect(run.stdout).toContain("~/.codex/hooks.json");
  expect(run.stdout).toContain("/hooks");
  const { hooks } = await Bun.file(user).json();
  expect(hooks.UserPromptSubmit).toHaveLength(2);
  expect(hooks.UserPromptSubmit[0]).toEqual(own);
  expect(hooks.UserPromptSubmit[1].hooks[0].command).toEndWith(" hook --agent codex --global");
  expect(hooks.SessionStart).toHaveLength(1);
  expect(loadken([], undefined, join(dir, "codex-both")).stdout).not.toContain("Updated");
  await rm(user);
});

test("connects the chosen agents and keeps their other settings", async () => {
  const claude = join(project, ".claude/settings.local.json");
  const codex = join(project, ".codex/hooks.json");
  const own = { hooks: [{ type: "command", command: "echo mine" }] };
  await Bun.write(claude, JSON.stringify({ model: "opus", hooks: { UserPromptSubmit: [own] } }));
  const groups = async (path: string) => (await Bun.file(path).json()).hooks.UserPromptSubmit;

  expect(loadken(["--agents", "claude-code,codex"], undefined, project).code).toBe(0);
  expect(loadken(["--agents", "claude-code"], undefined, project).code).toBe(0);

  expect((await Bun.file(claude).json()).model).toBe("opus");
  expect(await groups(claude)).toEqual([own, { hooks: [expect.objectContaining({ timeout: 5 })] }]);
  expect(await groups(codex)).toEqual([]);
  const starts = async (path: string) => (await Bun.file(path).json()).hooks.SessionStart;
  expect(await starts(claude)).toEqual([
    { matcher: "startup|clear|compact", hooks: [expect.objectContaining({ timeout: 5 })] },
  ]);
  expect(await starts(codex)).toEqual([]);
  const subagents = async (path: string) => (await Bun.file(path).json()).hooks.SubagentStart;
  expect(await subagents(claude)).toEqual([{ hooks: [expect.objectContaining({ timeout: 5 })] }]);
  expect(await subagents(codex)).toEqual([]);

  // Once set up, running it again shows how.
  const status = loadken([], undefined, project).stdout;
  expect(status).toContain("Codex (off)");
  expect(status).toContain("project, computer");
  expect(status).not.toContain("skills.sh");
  const config = join(project, "loadken.json");
  await Bun.write(config, '{ "everAsk": ["react-forms", "graphify"], "skillSets": { "qa": {} } }');
  const lists = loadken([], undefined, project).stdout;
  expect(lists).toMatch(/Ever ask +react-forms, graphify \(not installed\)/);
  expect(lists).toMatch(/Skill sets +qa/);
  await rm(config);

  // npx runs Loadken from a temporary folder: the hook must work without it.
  await rm(join(dir, "main.js"));
  const [, { hooks }] = await groups(claude);
  const run = Bun.spawnSync(["bash", "-c", hooks[0].command], {
    env: sandbox(),
    stdin: Buffer.from(JSON.stringify({ prompt: "Add a form", cwd: project })),
  });
  expect(run.stdout.toString()).toContain("react-forms");
});
