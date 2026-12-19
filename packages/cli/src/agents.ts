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
import { readJson } from "@loadken/core";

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
  matcher?: string;
  hooks: { type: string; command: string; timeout?: number }[];
}

interface Settings {
  hooks?: { [event: string]: HookGroup[] | undefined };
}

/**
 * The events Loadken answers: each prompt, to recommend skills, and the start of each session
 * (after a /clear or a compaction too), to bring the skills the user always wants.
 */
const EVENTS = ["UserPromptSubmit", "SessionStart"] as const;

/**
 * The starts that need the skills: a resumed or forked session already has them in its transcript,
 * which the agent replays. Claude Code and Codex name the starts the same way.
 */
export const SESSION_MATCHER = "startup|clear|compact";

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
    return readJson(path);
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
  const installed = installedPath();
  mkdirSync(dirname(installed), { recursive: true });
  if (running !== installed) copyFileSync(running, installed);
  return installed.replaceAll("\\", "/");
}

const installedPath = () => join(homedir(), ".loadken", "loadken.mjs");

/**
 * Replaces the copy the hooks run with this one, when they differ. Every project's hooks run the
 * same copy, so running Loadken in any project updates them all. True when it changed.
 */
export function refreshInstalled(): boolean {
  const running = realpathSync(process.argv[1] ?? "");
  const installed = installedPath();
  if (!existsSync(installed) || running === realpathSync(installed)) return false;
  if (readFileSync(running).equals(readFileSync(installed))) return false;
  copyFileSync(running, installed);
  return true;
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
 * Connected by an older Loadken: before 0.1.0-alpha.7 it did not answer the start of a session,
 * and 0.1.0-alpha.7 answered every start, resumed sessions included.
 */
export const isOutdated = (cwd: string, agent: Agent) =>
  isConnected(cwd, agent) &&
  !(
    readSettings(join(cwd, agent.hooks)).hooks?.SessionStart?.some(
      (group) => isLoadken(group) && group.matcher === SESSION_MATCHER,
    ) ?? false
  );

/**
 * Adds or removes Loadken's hooks and leaves the rest of the agent's settings as they were.
 * A hook left by Kynter goes either way.
 */
export function connect(cwd: string, agent: Agent, enabled: boolean) {
  const path = join(cwd, agent.hooks);
  const settings = readSettings(path);
  const others = (event: string) =>
    (settings.hooks?.[event] ?? []).filter((group) => !isLoadken(group) && !isKynter(group));
  const hasOurs = EVENTS.some(
    (event) => others(event).length !== (settings.hooks?.[event] ?? []).length,
  );
  if (!enabled && !hasOurs) return;

  const command = enabled ? `node "${install()}" hook` : "";
  const ours = (event: string): HookGroup[] =>
    enabled
      ? [
          {
            ...(event === "SessionStart" && { matcher: SESSION_MATCHER }),
            hooks: [{ type: "command", command, timeout: 5 }],
          },
        ]
      : [];
  const hooks = { ...settings.hooks };
  for (const event of EVENTS) {
    if (enabled || hooks[event]) hooks[event] = [...others(event), ...ours(event)];
  }
  settings.hooks = hooks;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
}
