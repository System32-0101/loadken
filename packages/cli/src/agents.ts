import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { readJson } from "@loadken/core";
import type { Scope } from "./essentials.ts";

export interface Agent {
  id: string;
  name: string;
  /** Paths that show it is in use, in the project or in the user's home folder. */
  detect: string[];
  /** Where the project's hooks go. */
  hooks: string;
  /** Where the hooks for all the user's projects go. */
  userHooks: () => string;
  /**
   * How that file is laid out: Claude Code's, with groups of hooks for each event, or
   * Antigravity's, with named hooks and the events of each.
   */
  layout: "claude" | "antigravity";
  note?: string;
}

export const AGENTS: Agent[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    detect: [".claude"],
    hooks: ".claude/settings.local.json",
    userHooks: () => join(homedir(), ".claude", "settings.json"),
    layout: "claude",
  },
  {
    id: "codex",
    name: "Codex",
    detect: [".codex"],
    hooks: ".codex/hooks.json",
    // Codex keeps its user settings in CODEX_HOME, ~/.codex unless it is set.
    userHooks: () => join(process.env.CODEX_HOME || join(homedir(), ".codex"), "hooks.json"),
    layout: "claude",
    note: "Codex asks you to approve new hooks: type /hooks in it.",
  },
  {
    id: "antigravity",
    name: "Antigravity",
    // Not .agents alone: other agents keep their skills in .agents/skills too.
    detect: [".agents/hooks.json", ".gemini/antigravity", ".gemini/antigravity-cli"],
    hooks: ".agents/hooks.json",
    // The app, the IDE and agy all read it.
    userHooks: () => join(homedir(), ".gemini", "config", "hooks.json"),
    layout: "antigravity",
    note: "Antigravity loads hooks without asking; in agy, /hooks lists them.",
  },
];

interface HookGroup {
  matcher?: string;
  /** Missing in a group the user left half-written. */
  hooks?: { type: string; command: string; timeout?: number }[];
}

interface Settings {
  hooks?: { [event: string]: HookGroup[] | undefined };
}

interface Handler {
  type?: string;
  command: string;
  timeout?: number;
}

/** Antigravity's hooks.json: hook names, each with its events, each with its commands. */
type NamedHooks = Record<string, { [event: string]: Handler[] | boolean | undefined }>;

/** Loadken's entry in Antigravity's hooks.json. */
const NAME = "loadken";

/** Its SessionStart opens a conversation; PreInvocation, with invocationNum 0, is the prompt. */
const ANTIGRAVITY_EVENTS = ["SessionStart", "PreInvocation"] as const;

/**
 * The events Loadken answers: each prompt, to recommend skills; the start of each session (after a
 * /clear or a compaction too), to bring the skills the user always wants; and the start of each
 * subagent, to bring those of the agents with a skill set.
 */
const EVENTS = ["UserPromptSubmit", "SessionStart", "SubagentStart"] as const;

/**
 * The starts that need the skills: a resumed or forked session already has them in its transcript,
 * which the agent replays. Claude Code and Codex name the starts the same way.
 */
export const SESSION_MATCHER = "startup|clear|compact";

const runs =
  (pattern: RegExp) =>
  ({ hooks }: HookGroup) =>
    hooks?.some(({ command }) => pattern.test(command)) ?? false;
const isLoadken = runs(/loadken.* hook( --agent codex)?( --global)?$/i);
/** Before 0.1.0-alpha.11, Codex's hooks for all projects did not say which agent ran them. */
const isUnnamedGlobal = runs(/loadken.* hook --global$/i);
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
export const isDetected = (cwd: string, { detect }: Agent) =>
  [cwd, homedir()].some((base) => detect.some((path) => existsSync(join(base, path))));

const readNamed = (path: string) => readSettings(path) as NamedHooks;

/** The agent's hooks file for this project, or for all the user's projects. */
export const hooksFile = (cwd: string, agent: Agent, scope: Scope = "project") =>
  scope === "computer" ? agent.userHooks() : join(cwd, agent.hooks);

/** Antigravity's events where Loadken's entry runs Loadken. */
const antigravityEvents = (path: string) => {
  const ours = readNamed(path)[NAME] ?? {};
  return ANTIGRAVITY_EVENTS.filter((event) => {
    const handlers = ours[event];
    return Array.isArray(handlers) && handlers.some(({ command }) => /loadken/i.test(command));
  });
};

export function isConnected(cwd: string, agent: Agent, scope: Scope = "project") {
  const path = hooksFile(cwd, agent, scope);
  return agent.layout === "antigravity"
    ? antigravityEvents(path).includes("PreInvocation")
    : (readSettings(path).hooks?.UserPromptSubmit?.some(isLoadken) ?? false);
}

/**
 * Whether the project has hooks of its own for the agent. The agent runs those and the user's
 * both, so the user's stay silent there. In the home folder Codex's two files are one.
 */
export const hasOwnHooks = (cwd: string, agent: Agent) =>
  resolve(hooksFile(cwd, agent)) !== resolve(agent.userHooks()) && isConnected(cwd, agent);

/** Whether the agent still runs Kynter's hook in this project. Antigravity came after it. */
export const runsKynter = (cwd: string, agent: Agent) =>
  agent.layout === "claude" &&
  (readSettings(hooksFile(cwd, agent)).hooks?.UserPromptSubmit?.some(isKynter) ?? false);

/**
 * Connected by an older Loadken: before 0.1.0-alpha.7 it did not answer the start of a session,
 * 0.1.0-alpha.7 answered every start, resumed sessions included, and before 0.1.0-alpha.13 it did
 * not answer the start of a subagent.
 */
export function isOutdated(cwd: string, agent: Agent, scope: Scope = "project") {
  if (!isConnected(cwd, agent, scope)) return false;
  const path = hooksFile(cwd, agent, scope);
  if (agent.layout === "antigravity") {
    return antigravityEvents(path).length < ANTIGRAVITY_EVENTS.length;
  }
  const { hooks = {} } = readSettings(path);
  const isUnnamed = (group: HookGroup) =>
    agent.id === "codex" && scope === "computer" && isUnnamedGlobal(group);
  return EVENTS.some((event) => {
    const ours = (hooks[event] ?? []).filter(isLoadken);
    const isCurrent = ({ matcher }: HookGroup) =>
      event !== "SessionStart" || matcher === SESSION_MATCHER;
    return !ours.some(isCurrent) || ours.some(isUnnamed);
  });
}

/**
 * The command the agent runs. Hooks for all projects say so, to give way to a project's own, and
 * name the agent whose hooks those are. Codex's in a project don't: Loadken answers it as it does
 * Claude Code, and Codex asks the user to approve a hook again when its command changes.
 */
const command = (agent: Agent, scope: Scope) =>
  [
    `node "${install()}" hook`,
    ...(agent.id === "antigravity" || (agent.id === "codex" && scope === "computer")
      ? [`--agent ${agent.id}`]
      : []),
    ...(scope === "computer" ? ["--global"] : []),
  ].join(" ");

const write = (path: string, settings: object) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(settings, null, 2)}\n`);
};

/**
 * Antigravity's hooks.json: Loadken's own entry, with the other hooks left as they were. It runs
 * commands through cmd.exe on Windows, where node and a quoted path work as they do in sh.
 */
function connectAntigravity(path: string, agent: Agent, enabled: boolean, scope: Scope) {
  const settings = readNamed(path);
  if (!enabled && !(NAME in settings)) return;
  const { [NAME]: _, ...others } = settings;
  const handler = { type: "command", command: command(agent, scope), timeout: 5 };
  write(
    path,
    enabled
      ? {
          ...others,
          [NAME]: Object.fromEntries(ANTIGRAVITY_EVENTS.map((event) => [event, [handler]])),
        }
      : others,
  );
}

/**
 * Adds or removes Loadken's hooks and leaves the rest of the agent's settings as they were.
 * A hook left by Kynter goes either way. With scope "computer", in the file for all projects.
 */
export function connect(cwd: string, agent: Agent, enabled: boolean, scope: Scope = "project") {
  const path = hooksFile(cwd, agent, scope);
  if (agent.layout === "antigravity") return connectAntigravity(path, agent, enabled, scope);
  const settings = readSettings(path);
  const others = (event: string) =>
    (settings.hooks?.[event] ?? []).filter((group) => !isLoadken(group) && !isKynter(group));
  const hasOurs = EVENTS.some(
    (event) => others(event).length !== (settings.hooks?.[event] ?? []).length,
  );
  if (!enabled && !hasOurs) return;

  const run = enabled ? command(agent, scope) : "";
  const ours = (event: string): HookGroup[] =>
    enabled
      ? [
          {
            ...(event === "SessionStart" && { matcher: SESSION_MATCHER }),
            hooks: [{ type: "command", command: run, timeout: 5 }],
          },
        ]
      : [];
  const hooks = { ...settings.hooks };
  for (const event of EVENTS) {
    if (enabled || hooks[event]) hooks[event] = [...others(event), ...ours(event)];
  }
  settings.hooks = hooks;
  write(path, settings);
}
