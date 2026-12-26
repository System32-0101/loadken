import { homedir } from "node:os";
import { relative } from "node:path";
import { profileProject, projectTechnologies } from "@loadken/core";
import { localSkills } from "@loadken/providers";
import pkg from "../package.json" with { type: "json" };
import {
  AGENTS,
  type Agent,
  connect,
  hooksFile,
  isConnected,
  isDetected,
  isOutdated,
  refreshInstalled,
  runsKynter,
} from "./agents.ts";
import {
  type Config,
  hasProjectConfig,
  loadConfig,
  readProjectConfig,
  readUserConfig,
  renameKynterConfig,
  SOURCES,
  type Source,
  saveProjectConfig,
  saveUserConfig,
} from "./config.ts";
import {
  detectRunner,
  ESSENTIALS,
  type Essential,
  install,
  installCommand,
  missing,
  type Scope,
} from "./essentials.ts";
import { type Choice, choose, dim, link, mark, pick, printFact, printMarked } from "./ui.ts";

const SOURCE_HINTS: Record<Source, string> = {
  project: "skills in this repository",
  computer: "skills you installed for all your projects",
  "skills.sh": "skills you could install: anyone can publish there, so read them first",
};

async function askAgents(cwd: string, initial: string[]): Promise<string[] | null> {
  return choose(
    "Which coding agents will work in this project?",
    AGENTS.map((agent) => ({
      value: agent.id,
      label: agent.name,
      hint: isDetected(cwd, agent) ? "detected" : "",
    })),
    initial,
  );
}

async function askUse({ ask, sources }: Config): Promise<Pick<Config, "ask" | "sources"> | null> {
  const mode = await pick(
    "When Loadken finds useful skills",
    [
      { value: "ask", label: "Ask me which ones to use" },
      { value: "auto", label: "Let the agent choose" },
    ],
    ask ? "ask" : "auto",
  );
  if (!mode) return null;
  const chosen = await choose(
    "Where should it look for them?",
    SOURCES.map((value) => ({ value, label: value, hint: SOURCE_HINTS[value] })),
    [...sources],
  );
  return (
    chosen && { ask: mode === "ask", sources: SOURCES.filter((source) => chosen.includes(source)) }
  );
}

/**
 * Asks for a list of the project's: the skills it always uses, or those to ask about in every
 * request. The user's own list is edited in their home folder. Those `taken` by another list are
 * not offered.
 */
async function askSkills(
  cwd: string,
  list: "always" | "everAsk",
  question: string,
  taken: string[] = [],
): Promise<string[] | null> {
  const personal = readUserConfig()[list] ?? [];
  const current = readProjectConfig(cwd)[list] ?? [];
  const options: Choice[] = localSkills(cwd)
    .map(({ id }) => id.replace("skill:", ""))
    .filter((name) => !personal.includes(name) && !taken.includes(name))
    .sort()
    .map((name) => ({ value: name, label: name }));
  if (!options.length) return current;

  const isOption = (name: string) => options.some(({ value }) => value === name);
  const chosen = await choose(question, options, current.filter(isOption));
  // Keeps the skills a teammate chose and this computer does not have.
  return chosen && [...current.filter((name) => !isOption(name)), ...chosen];
}

const askAlways = (cwd: string) =>
  askSkills(cwd, "always", "Which skills should it always use, without asking?");

/** After the always-on skills, the project's and the user's: a skill is in one list only. */
async function askEverAsk(cwd: string, always: string[]) {
  const taken = [...always, ...(readUserConfig().always ?? [])];
  const question = "Which skills should it ask you about in every request?";
  const everAsk = await askSkills(cwd, "everAsk", question, taken);
  return everAsk?.filter((name) => !always.includes(name));
}

const installedNames = (cwd: string) => localSkills(cwd).map(({ id }) => id.replace("skill:", ""));

/** Asks which essentials to offer. What a skill installs or sends is said before the question. */
function askEssentials(options: readonly Essential[], initial: string[]) {
  for (const { name, warning } of options) {
    if (warning) console.log(`\n  ${dim(`${name}: ${warning}.`)}`);
  }
  return choose(
    "Which essential skills should Loadken offer when they fit the request?",
    options.map(({ name, description }) => ({ value: name, label: name, hint: description })),
    initial.filter((name) => options.some((essential) => essential.name === name)),
  );
}

async function installEssentials(cwd: string, essentials: Essential[], scope: Scope) {
  for (const essential of essentials) {
    const isInstalled = install(essential, scope, cwd);
    await printMarked(
      essential.name,
      isInstalled
        ? "installed"
        : `not installed: run ${installCommand(essential, scope, detectRunner())}`,
    );
  }
}

/**
 * First run: offers the essentials, for all the user's projects or for this one. When there are
 * some already, from the user or from the repository, installs the ones this computer lacks.
 */
async function setUpEssentials(cwd: string) {
  const personal = readUserConfig().essentials ?? [];
  const shared = readProjectConfig(cwd).essentials ?? [];
  if (personal.length || shared.length) {
    const installed = installedNames(cwd);
    const lacking: [Essential, Scope][] = [
      ...missing(personal, installed).map((essential): [Essential, Scope] => [
        essential,
        "computer",
      ]),
      ...missing(shared, installed).map((essential): [Essential, Scope] => [essential, "project"]),
    ];
    if (!lacking.length) return;
    const names = lacking.map(([{ name }]) => name).join(", ");
    const answer = await pick(`Install the essential skills this computer lacks: ${names}?`, [
      { value: "yes", label: "Install them" },
      { value: "no", label: "Not now" },
    ]);
    console.log();
    for (const [essential, scope] of answer === "yes" ? lacking : []) {
      await installEssentials(cwd, [essential], scope);
    }
    return;
  }

  const high = ESSENTIALS.filter(({ priority }) => priority === "high").map(({ name }) => name);
  const chosen = await askEssentials(ESSENTIALS, high);
  if (!chosen?.length) return;
  const scope = await pick<Scope>("Where should they go?", [
    { value: "computer", label: "All your projects", hint: "installed on this computer" },
    { value: "project", label: "This project", hint: "installed here and saved in loadken.json" },
  ]);
  if (!scope) return;
  if (scope === "computer") saveUserConfig({ essentials: chosen });
  else saveProjectConfig(cwd, { essentials: chosen });
  console.log();
  await installEssentials(cwd, missing(chosen, installedNames(cwd)), scope);
}

/**
 * First run: the skills to use in every request, for all the user's projects or for this one.
 * Skipped when there are some already, from the user or from the repository.
 */
async function setUpAlways(cwd: string) {
  if (loadConfig(cwd).always.length) return;
  const options: Choice[] = installedNames(cwd)
    .sort()
    .map((name) => ({ value: name, label: name }));
  if (!options.length) return;
  console.log(`\n  ${dim("Their instructions go into every session, so each one costs context.")}`);
  const chosen = await choose("Which skills should it always use, without asking?", options, []);
  if (!chosen?.length) return;
  const scope = await pick<Scope>("Where should they apply?", [
    { value: "computer", label: "All your projects", hint: "saved in your home folder" },
    { value: "project", label: "This project", hint: "saved in loadken.json" },
  ]);
  if (scope === "computer") saveUserConfig({ always: chosen });
  else if (scope === "project") saveProjectConfig(cwd, { always: chosen });
}

/** The project's essentials. The user's own list is edited in their home folder. */
async function askProjectEssentials(cwd: string): Promise<string[] | null> {
  const personal = readUserConfig().essentials ?? [];
  const current = readProjectConfig(cwd).essentials ?? [];
  const options = ESSENTIALS.filter(({ name }) => !personal.includes(name));
  if (!options.length) return current;

  const isOption = (name: string) => options.some((essential) => essential.name === name);
  const chosen = await askEssentials(options, current);
  // Keeps the names the catalog no longer has, as askSkills keeps a teammate's skills.
  return chosen && [...current.filter((name) => !isOption(name)), ...chosen];
}

/** Where the hooks of the agent go, said the short way: from the project, or from the home folder. */
const hooksSaid = (cwd: string, agent: Agent, scope: Scope) =>
  scope === "computer"
    ? `~/${relative(homedir(), hooksFile(cwd, agent, scope)).replaceAll("\\", "/")}`
    : agent.hooks;

/** Asks whether the agents work in this project or in all the user's projects. */
const askScope = (initial: Scope = "project") =>
  pick<Scope>(
    "Where should Loadken work?",
    [
      { value: "project", label: "This project", hint: "its hooks go in this project" },
      { value: "computer", label: "All your projects", hint: "its hooks go in your home folder" },
    ],
    initial,
  );

async function connectAgents(cwd: string, chosen: string[], scope: Scope = "project") {
  console.log();
  for (const agent of AGENTS) {
    const enabled = chosen.includes(agent.id);
    connect(cwd, agent, enabled, scope);
    if (enabled) await printMarked(agent.name, `connected  ${dim(hooksSaid(cwd, agent, scope))}`);
    if (enabled && agent.note) console.log(`  ${agent.note}`);
  }
  const off = scope === "computer" ? "outside the projects that connect it" : "in this project";
  const keepOut =
    scope === "project"
      ? `\n  ${dim("These files point to Loadken on this computer: keep them out of git.")}`
      : `\n  ${dim("A project connected on its own keeps its hooks: those run there instead.")}`;
  console.log(
    chosen.length
      ? `\n  Open a new session${scope === "computer" ? " in any project" : ""} and write any prompt.${keepOut}\n`
      : `  Loadken is off ${off}.\n`,
  );
}

const nothingChanged = () => console.log("\n  Nothing changed.\n");

/** First run in a project. A loadken.json that came with the repository is respected. */
async function setUp(cwd: string) {
  const detected = AGENTS.filter((agent) => isDetected(cwd, agent)).map(({ id }) => id);
  const agents = await askAgents(cwd, detected);
  if (!agents) return nothingChanged();
  const scope = agents.length ? await askScope() : "project";
  if (!scope) return nothingChanged();

  // For all projects, the choice is the user's; a loadken.json from the repository still wins.
  if (agents.length && (scope === "computer" || !hasProjectConfig(cwd))) {
    const config = loadConfig(cwd);
    const use = await askUse(config);
    if (!use) return nothingChanged();
    const isSame = use.ask === config.ask && String(use.sources) === String(config.sources);
    if (scope === "computer") saveUserConfig(use);
    else if (!isSame) saveProjectConfig(cwd, use);
  }
  if (agents.length) {
    await setUpEssentials(cwd);
    await setUpAlways(cwd);
  }
  await connectAgents(cwd, agents, scope);
}

/** The agents connected in this project, and those connected for all the user's projects. */
const connectedIn = (cwd: string, scope: Scope) =>
  AGENTS.filter((agent) => isConnected(cwd, agent, scope)).map(({ id }) => id);

/** Later runs: shows how Loadken is set up and lets the user change it. */
async function manage(cwd: string) {
  const config = loadConfig(cwd);
  const { ask, sources, always, everAsk, essentials, skillSets } = config;
  const connected = connectedIn(cwd, "project");
  const everywhere = connectedIn(cwd, "computer");
  const agents = AGENTS.map(({ id, name }) =>
    connected.includes(id)
      ? mark(` ${name} `)
      : everywhere.includes(id)
        ? `${mark(` ${name} `)} ${dim("(all your projects)")}`
        : dim(`${name} (off)`),
  );
  printFact("Agents", agents.join("  "));
  printFact("Choice", ask ? "asks which skills to use" : "the agent chooses");
  printFact("Sources", sources.join(", ") || "none");
  const installed = installedNames(cwd);
  const said = (names: string[]) =>
    names
      .map((name) => (installed.includes(name) ? name : dim(`${name} (not installed)`)))
      .join(", ") || "none";
  printFact("Always", said(always));
  printFact("Ever ask", said(everAsk));
  printFact("Essentials", essentials.join(", ") || "none");
  printFact("Skill sets", skillSets.join(", ") || "none");
  if (!process.stdin.isTTY) return;

  const change = await pick("What do you want to change?", [
    { value: "nothing", label: "Nothing" },
    { value: "agents", label: "Agents" },
    { value: "settings", label: "Settings" },
  ]);
  if (change === "agents") {
    const scope = await askScope(connected.length || !everywhere.length ? "project" : "computer");
    const chosen = scope && (await askAgents(cwd, scope === "project" ? connected : everywhere));
    return scope && chosen ? connectAgents(cwd, chosen, scope) : nothingChanged();
  }
  if (change === "settings") {
    const use = await askUse(config);
    const projectAlways = use && (await askAlways(cwd));
    const projectEverAsk = projectAlways && (await askEverAsk(cwd, projectAlways));
    const projectEssentials = projectEverAsk && (await askProjectEssentials(cwd));
    if (!use || !projectAlways || !projectEverAsk || !projectEssentials) return nothingChanged();
    saveProjectConfig(cwd, {
      ...use,
      always: projectAlways,
      everAsk: projectEverAsk,
      essentials: projectEssentials,
    });
    const lacking = missing(projectEssentials, installedNames(cwd));
    if (lacking.length) console.log();
    await installEssentials(cwd, lacking, "project");
    return console.log("\n  Saved in loadken.json. It applies from your next prompt.\n");
  }
  console.log();
}

/** The user's own files don't stop a project's setup: one that can't be read is left for later. */
function needsUpdate(cwd: string, agent: Agent, scope: Scope) {
  try {
    return isOutdated(cwd, agent, scope);
  } catch (error) {
    if (scope === "project") throw error;
    return false;
  }
}

/**
 * Sets Loadken up in the project at `cwd`, or manages it there. Given agents are not asked for,
 * and `global` connects them for all the user's projects.
 */
export async function init(cwd: string, given?: string[], global = false) {
  // The hooks run a copy of this file, which has to be the bundle: the source imports others.
  if (/\.[cm]?tsx?$/.test(process.argv[1] ?? "")) {
    throw new Error(
      "Run the built Loadken to set it up: pnpm build, then node packages/cli/dist/main.js",
    );
  }
  const unknown = given?.find((id) => !AGENTS.some((agent) => agent.id === id));
  if (unknown !== undefined) {
    throw new Error(
      `Unknown agent: ${unknown}. Available: ${AGENTS.map(({ id }) => id).join(", ")}`,
    );
  }
  // Kynter was Loadken's name before 0.1.0-alpha.3.
  const renamed = [
    ...renameKynterConfig(cwd),
    ...AGENTS.filter((agent) => runsKynter(cwd, agent)).map((agent) => {
      connect(cwd, agent, true);
      return agent.hooks;
    }),
  ];
  const isRefreshed = refreshInstalled();
  // Hooks from before 0.1.0-alpha.8 open no session, or also the resumed ones, and those from
  // before 0.1.0-alpha.13 no subagent. Codex's for all projects, from before 0.1.0-alpha.11, don't
  // name it.
  const updated = (["project", "computer"] as const).flatMap((scope) =>
    AGENTS.filter((agent) => needsUpdate(cwd, agent, scope)).map((agent) => ({ agent, scope })),
  );
  for (const { agent, scope } of updated) connect(cwd, agent, true, scope);
  if (global && !given) throw new Error("--global connects the agents given with --agents");
  const isSetUp = AGENTS.some(
    (agent) => isConnected(cwd, agent) || isConnected(cwd, agent, "computer"),
  );
  if (!given && !isSetUp && !process.stdin.isTTY) {
    throw new Error("Choose the agents with --agents: there is no terminal to ask in");
  }

  console.log();
  await printMarked("Loadken", "The right skill for every prompt");
  console.log(
    `  ${dim("made by Systemm32 at")} ${link("dmrstudio.dev", "https://dmrstudio.dev")}\n`,
  );
  const technologies = [...projectTechnologies(profileProject(cwd))];
  printFact("Project", technologies.join(", ") || "no known technologies yet");
  printFact("Skills", `${localSkills(cwd).length} installed`);
  if (renamed.length) printFact("Kynter", `is now Loadken in ${renamed.map(dim).join(", ")}`);
  if (isRefreshed) printFact("Version", `${pkg.version}, now the one your agents run`);
  if (updated.length) {
    const files = updated.map(({ agent, scope }) => dim(hooksSaid(cwd, agent, scope)));
    printFact("Updated", `the hooks in ${files.join(", ")}`);
    // Codex runs a changed hook only once the user approves it again.
    for (const note of new Set(updated.map(({ agent }) => agent.note))) {
      if (note) console.log(`  ${note}`);
    }
  }

  if (given) await connectAgents(cwd, given, global ? "computer" : "project");
  else if (isSetUp) await manage(cwd);
  else await setUp(cwd);
}
