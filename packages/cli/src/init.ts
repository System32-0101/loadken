import { profileProject, projectTechnologies } from "@loadken/core";
import { localSkills } from "@loadken/providers";
import { AGENTS, connect, isConnected, isDetected, runsKynter } from "./agents.ts";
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
} from "./config.ts";
import { type Choice, choose, dim, link, mark, pick, printFact, printMarked } from "./ui.ts";

const SOURCE_HINTS: Record<Source, string> = {
  project: "skills in this repository",
  computer: "skills you installed for all your projects",
  "skills.sh": "skills you could install",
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

/** Skills the project always uses. The user's own list is edited in their home folder. */
async function askAlways(cwd: string): Promise<string[] | null> {
  const personal = readUserConfig().always ?? [];
  const current = readProjectConfig(cwd).always ?? [];
  const options: Choice[] = localSkills(cwd)
    .map(({ id }) => id.replace("skill:", ""))
    .filter((name) => !personal.includes(name))
    .sort()
    .map((name) => ({ value: name, label: name }));
  if (!options.length) return current;

  const isOption = (name: string) => options.some(({ value }) => value === name);
  const chosen = await choose(
    "Which skills should it always use, without asking?",
    options,
    current.filter(isOption),
  );
  // Keeps the skills a teammate chose and this computer does not have.
  return chosen && [...current.filter((name) => !isOption(name)), ...chosen];
}

async function connectAgents(cwd: string, chosen: string[]) {
  console.log();
  for (const agent of AGENTS) {
    const enabled = chosen.includes(agent.id);
    connect(cwd, agent, enabled);
    if (enabled) await printMarked(agent.name, `connected  ${dim(agent.hooks)}`);
    if (enabled && agent.note) console.log(`  ${agent.note}`);
  }
  console.log(
    chosen.length
      ? `\n  Open a new session and write any prompt.\n  ${dim("These files point to Loadken on this computer: keep them out of git.")}\n`
      : "  Loadken is off in this project.\n",
  );
}

const nothingChanged = () => console.log("\n  Nothing changed.\n");

/** First run in a project. A loadken.json that came with the repository is respected. */
async function setUp(cwd: string) {
  const detected = AGENTS.filter((agent) => isDetected(cwd, agent)).map(({ id }) => id);
  const agents = await askAgents(cwd, detected);
  if (!agents) return nothingChanged();

  if (agents.length && !hasProjectConfig(cwd)) {
    const config = loadConfig(cwd);
    const use = await askUse(config);
    if (!use) return nothingChanged();
    const isSame = use.ask === config.ask && String(use.sources) === String(config.sources);
    if (!isSame) saveProjectConfig(cwd, use);
  }
  await connectAgents(cwd, agents);
}

/** Later runs: shows how Loadken is set up and lets the user change it. */
async function manage(cwd: string) {
  const config = loadConfig(cwd);
  const { ask, sources, always, essentials } = config;
  const connected = AGENTS.filter((agent) => isConnected(cwd, agent)).map(({ id }) => id);
  const agents = AGENTS.map(({ id, name }) =>
    connected.includes(id) ? mark(` ${name} `) : dim(`${name} (off)`),
  );
  printFact("Agents", agents.join("  "));
  printFact("Choice", ask ? "asks which skills to use" : "the agent chooses");
  printFact("Sources", sources.join(", ") || "none");
  printFact("Always", always.join(", ") || "none");
  printFact("Essentials", essentials.join(", ") || "none");
  if (!process.stdin.isTTY) return;

  const change = await pick("What do you want to change?", [
    { value: "nothing", label: "Nothing" },
    { value: "agents", label: "Agents" },
    { value: "settings", label: "Settings" },
  ]);
  if (change === "agents") {
    const chosen = await askAgents(cwd, connected);
    return chosen ? connectAgents(cwd, chosen) : nothingChanged();
  }
  if (change === "settings") {
    const use = await askUse(config);
    const projectAlways = use && (await askAlways(cwd));
    if (!use || !projectAlways) return nothingChanged();
    saveProjectConfig(cwd, { ...use, always: projectAlways });
    return console.log("\n  Saved in loadken.json. It applies from your next prompt.\n");
  }
  console.log();
}

/** Sets Loadken up in the project at `cwd`, or manages it there. Given agents are not asked for. */
export async function init(cwd: string, given?: string[]) {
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
  const isSetUp = AGENTS.some((agent) => isConnected(cwd, agent));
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

  if (given) await connectAgents(cwd, given);
  else if (isSetUp) await manage(cwd);
  else await setUp(cwd);
}
