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

export interface Agent {
  id: string;
  name: string;
  /** Its folder, both in the project and for the user. */
  folder: string;
  /** Where the project's hooks go. */
  hooks: string;
  note?: string;
}

export const AGENTS: Agent[] = [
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

const runs =
  (pattern: RegExp) =>
  ({ hooks }: HookGroup) =>
    hooks.some(({ command }) => pattern.test(command));
const isLoadken = runs(/loadken.* hook$/i);
/** Kynter was Loadken's name before 0.1.0-alpha.3. */
const isKynter = runs(/kynter.* hook$/i);

function readSettings(path: string): Settings {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Loadken can't read ${path}: it is not valid JSON`);
  }
}

/**
 * Copies Loadken to a fixed place and returns its path. npx and bunx run it from a temporary folder,
 * and hooks have to keep working after that folder is gone.
 */
function install(): string {
  const running = realpathSync(process.argv[1] ?? "");
  const installed = join(homedir(), ".loadken", "loadken.mjs");
  mkdirSync(dirname(installed), { recursive: true });
  if (running !== installed) copyFileSync(running, installed);
  return installed.replaceAll("\\", "/");
}

/** Whether the agent seems to be in use, in the project or on the computer. */
export const isDetected = (cwd: string, { folder }: Agent) =>
  [cwd, homedir()].some((base) => existsSync(join(base, folder)));

export const isConnected = (cwd: string, { hooks }: Agent) =>
  readSettings(join(cwd, hooks)).hooks?.UserPromptSubmit?.some(isLoadken) ?? false;

/** Whether the agent still runs Kynter's hook in this project. */
export const runsKynter = (cwd: string, { hooks }: Agent) =>
  readSettings(join(cwd, hooks)).hooks?.UserPromptSubmit?.some(isKynter) ?? false;

/**
 * Adds or removes Loadken's hook and leaves the rest of the agent's settings as they were.
 * A hook left by Kynter goes either way.
 */
export function connect(cwd: string, agent: Agent, enabled: boolean) {
  const path = join(cwd, agent.hooks);
  const settings = readSettings(path);
  const groups = settings.hooks?.UserPromptSubmit ?? [];
  const others = groups.filter((group) => !isLoadken(group) && !isKynter(group));
  if (!enabled && others.length === groups.length) return;

  const added = enabled
    ? [{ hooks: [{ type: "command", command: `node "${install()}" hook`, timeout: 5 }] }]
    : [];
  settings.hooks = { ...settings.hooks, UserPromptSubmit: [...others, ...added] };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
}
