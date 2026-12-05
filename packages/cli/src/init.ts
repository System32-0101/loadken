import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { profileProject, projectTechnologies } from "@kynter/core";
import { localSkills } from "@kynter/providers";
import { choose, dim, link, printMarked } from "./ui.ts";

interface Agent {
  id: string;
  name: string;
  /** Its folder, both in the project and for the user. */
  folder: string;
  /** Where the project's hooks go. */
  hooks: string;
  note?: string;
}

const AGENTS: Agent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    folder: ".claude",
    hooks: ".claude/settings.local.json",
  },
  {
    id: "codex",
    name: "Codex",
    folder: ".codex",
    hooks: ".codex/hooks.json",
    note: "Codex asks you to approve new hooks: type /hooks in it.",
  },
];

interface HookGroup {
  hooks: { type: string; command: string; timeout?: number }[];
}

interface Settings {
  hooks?: { UserPromptSubmit?: HookGroup[]; [event: string]: HookGroup[] | undefined };
}

const isKynter = ({ hooks }: HookGroup) =>
  hooks.some(({ command }) => /kynter.* hook$/i.test(command));

function readSettings(path: string): Settings {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Kynter can't read ${path}: it is not valid JSON`);
  }
}

/**
 * Copies Kynter to a fixed place and returns its path. npx and bunx run it from a temporary folder,
 * and hooks have to keep working after that folder is gone.
 */
function install(): string {
  const running = realpathSync(process.argv[1] ?? "");
  const installed = join(homedir(), ".kynter", "kynter.mjs");
  mkdirSync(dirname(installed), { recursive: true });
  if (running !== installed) copyFileSync(running, installed);
  return installed.replaceAll("\\", "/");
}

/** Adds or removes Kynter's hook and leaves the rest of the agent's settings as they were. */
function connect(cwd: string, agent: Agent, enabled: boolean) {
  const path = join(cwd, agent.hooks);
  const settings = readSettings(path);
  const groups = settings.hooks?.UserPromptSubmit ?? [];
  const others = groups.filter((group) => !isKynter(group));
  if (!enabled && others.length === groups.length) return;

  const added = enabled
    ? [{ hooks: [{ type: "command", command: `node "${install()}" hook`, timeout: 5 }] }]
    : [];
  settings.hooks = { ...settings.hooks, UserPromptSubmit: [...others, ...added] };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
}

async function askAgents(cwd: string): Promise<string[] | null> {
  if (!process.stdin.isTTY)
    throw new Error("Choose the agents with --agents: there is no terminal to ask in");
  const isPresent = ({ folder }: Agent) =>
    [cwd, homedir()].some((base) => existsSync(join(base, folder)));

  return choose(
    "Which coding agents will work in this project?",
    AGENTS.map((agent) => ({
      value: agent.id,
      label: agent.name,
      hint: isPresent(agent) ? "detected" : "",
    })),
    AGENTS.filter(isPresent).map(({ id }) => id),
  );
}

/** Connects Kynter to the agents of the project at `cwd`. Asks which ones unless they are given. */
export async function init(cwd: string, given?: string[]) {
  const unknown = given?.find((id) => !AGENTS.some((agent) => agent.id === id));
  if (unknown !== undefined) {
    throw new Error(
      `Unknown agent: ${unknown}. Available: ${AGENTS.map(({ id }) => id).join(", ")}`,
    );
  }

  console.log();
  await printMarked("Kynter", "The right skill for every prompt");
  console.log(`  ${dim("made by Systemm32 at")} ${link("dmrstudio.dev", "https://dmrstudio.dev")}`);
  const technologies = [...projectTechnologies(profileProject(cwd))];
  console.log(`\n  ${dim("Project")}  ${technologies.join(", ") || "no known technologies yet"}`);
  console.log(`  ${dim("Skills")}   ${localSkills(cwd).length} installed`);

  const chosen = given ?? (await askAgents(cwd));
  if (!chosen) return console.log("\n  Nothing changed.\n");

  console.log();
  for (const agent of AGENTS) {
    const enabled = chosen.includes(agent.id);
    connect(cwd, agent, enabled);
    if (enabled) await printMarked(agent.name, `connected  ${dim(agent.hooks)}`);
    if (enabled && agent.note) console.log(`  ${agent.note}`);
  }
  console.log(
    chosen.length
      ? `\n  Open a new session and write any prompt.\n  ${dim("These files point to Kynter on this computer: keep them out of git.")}\n`
      : "  Kynter is off in this project.\n",
  );
}
