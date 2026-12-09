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

function loadken(args: string[], input?: object, cwd = dir) {
  const home = join(dir, "home");
  const run = Bun.spawnSync(["node", join(dir, "main.js"), ...args], {
    cwd,
    env: { ...process.env, HOME: home, USERPROFILE: home },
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

test("sources limits where suggestions come from", async () => {
  const config = join(project, "loadken.json");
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

  expect(context("Gracias")).toContain("always wants");
  expect(context("Add a form").match(/- react-forms/g)).toHaveLength(1);
  await rm(config);
});

test("essentials come first with requests, not with a thanks, and are not suggested again", async () => {
  const config = join(dir, "home/.loadken.json");
  await Bun.write(config, '{ "essentials": ["vue-forms"] }');

  const text = context("Add a form to the signup page");
  expect(text).toContain("essential skills the user chose");
  expect(text.indexOf("- vue-forms")).toBeLessThan(text.indexOf("installed skills that fit"));
  expect(text.match(/- vue-forms/g)).toHaveLength(1);
  expect(hook("Gracias").stdout).not.toContain("vue-forms");
  await rm(config);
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

  // Once set up, running it again shows how.
  const status = loadken([], undefined, project).stdout;
  expect(status).toContain("Codex (off)");
  expect(status).toContain("project, computer, skills.sh");

  // npx runs Loadken from a temporary folder: the hook must work without it.
  await rm(join(dir, "main.js"));
  const [, { hooks }] = await groups(claude);
  const run = Bun.spawnSync(["bash", "-c", hooks[0].command], {
    env: { ...process.env, HOME: join(dir, "home"), USERPROFILE: join(dir, "home") },
    stdin: Buffer.from(JSON.stringify({ prompt: "Add a form", cwd: project })),
  });
  expect(run.stdout.toString()).toContain("react-forms");
});
