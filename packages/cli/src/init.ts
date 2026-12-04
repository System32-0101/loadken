import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { intro, isCancel, log, multiselect, outro } from "@clack/prompts";
import { profileProject, projectTechnologies } from "@kynter/core";
import { localSkills } from "@kynter/providers";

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

/** Adds or removes Kynter's hook and leaves the rest of the agent's settings as they were. */
function connect(cwd: string, agent: Agent, enabled: boolean) {
  const path = join(cwd, agent.hooks);
  const settings = readSettings(path);
  const groups = settings.hooks?.UserPromptSubmit ?? [];
  const others = groups.filter((group) => !isKynter(group));
  if (!enabled && others.length === groups.length) return;

  const main = realpathSync(process.argv[1] ?? "").replaceAll("\\", "/");
  const hook = { type: "command", command: `node "${main}" hook`, timeout: 5 };
  settings.hooks = {
    ...settings.hooks,
    UserPromptSubmit: enabled ? [...others, { hooks: [hook] }] : others,
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
}

async function askAgents(cwd: string): Promise<string[] | null> {
  const isPresent = ({ folder }: Agent) =>
    [cwd, homedir()].some((base) => existsSync(join(base, folder)));

  const answer = await multiselect({
    message: "Which coding agents will work in this project?",
    options: AGENTS.map((agent) => ({
      value: agent.id,
      label: agent.name,
      ...(isPresent(agent) && { hint: "detected" }),
    })),
    initialValues: AGENTS.filter(isPresent).map(({ id }) => id),
    required: false,
  });
  return isCancel(answer) ? null : answer;
}

/** Connects Kynter to the agents of the project at `cwd`. Asks which ones unless they are given. */
export async function init(cwd: string, given?: string[]) {
  const unknown = given?.find((id) => !AGENTS.some((agent) => agent.id === id));
  if (unknown !== undefined) {
    throw new Error(
      `Unknown agent: ${unknown}. Available: ${AGENTS.map(({ id }) => id).join(", ")}`,
    );
  }

  intro("Kynter");
  const technologies = [...projectTechnologies(profileProject(cwd))];
  log.info(`Project: ${technologies.join(", ") || "no known technologies yet"}`);
  log.info(`Skills installed: ${localSkills(cwd).length}`);

  const chosen = given ?? (await askAgents(cwd));
  if (!chosen) return outro("Nothing changed.");

  for (const agent of AGENTS) {
    const enabled = chosen.includes(agent.id);
    connect(cwd, agent, enabled);
    if (enabled) log.success(`${agent.name} connected (${agent.hooks})`);
    if (enabled && agent.note) log.warn(agent.note);
  }
  outro(
    chosen.length
      ? "Open a new session and write any prompt. These files point to Kynter on this computer: keep them out of git."
      : "Kynter is off in this project.",
  );
}
