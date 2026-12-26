import { existsSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { readJson } from "@loadken/core";

export const SOURCES = ["project", "computer", "skills.sh"] as const;
export type Source = (typeof SOURCES)[number];

/**
 * skills.sh is left out: its install counts and audits don't stop malicious skills (JFrog,
 * December 2026), so searching there is the user's choice.
 */
const DEFAULT_SOURCES: readonly Source[] = ["project", "computer"];

/** What loadken.json says for any agent, and what a skill set changes for one. */
export interface Settings {
  /** Ask which suggested skills to use. When false, the agent chooses. */
  ask: boolean;
  /** Where suggestions come from. */
  sources: readonly Source[];
  /** Skills to use in every request, without asking. */
  always: string[];
  /** Skills to ask about in every request, whether or not they seem to help. */
  everAsk: string[];
  /** Essential skills: offered before the other suggestions when they fit the request. */
  essentials: string[];
}

/** A loadken.json, the project's or the user's. */
export interface ConfigFile extends Partial<Settings> {
  /** Skill sets: settings of their own for some agents, by the agent's name. */
  skillSets?: Record<string, Partial<Settings>>;
}

/** The settings in use, with both files read. */
export interface Config extends Settings {
  /** The agent whose skill set is in use, or null with the general settings. */
  agent: string | null;
  /** The agents that have a skill set. */
  skillSets: string[];
}

const DEFAULTS: Settings = {
  ask: true,
  sources: DEFAULT_SOURCES,
  always: [],
  everAsk: [],
  essentials: [],
};

const projectFile = (cwd: string) => join(cwd, "loadken.json");

function read(path: string): ConfigFile {
  if (!existsSync(path)) return {};
  try {
    return readJson(path);
  } catch {
    throw new Error(`Loadken: ${path} is not valid JSON`);
  }
}

/**
 * Kynter was Loadken's name before 0.1.0-alpha.3. Renames its settings files, the project's and
 * the user's, unless Loadken already has its own. Returns the new paths.
 */
export function renameKynterConfig(cwd: string): string[] {
  const files: [string, string][] = [
    [join(cwd, "kynter.json"), projectFile(cwd)],
    [join(homedir(), ".kynter.json"), join(homedir(), ".loadken.json")],
  ];
  return files
    .filter(([from, to]) => existsSync(from) && !existsSync(to))
    .map(([from, to]) => {
      renameSync(from, to);
      return to;
    });
}

const userFile = () => join(homedir(), ".loadken.json");

export const readUserConfig = () => read(userFile());
export const readProjectConfig = (cwd: string) => read(projectFile(cwd));
export const hasProjectConfig = (cwd: string) => existsSync(projectFile(cwd));

/**
 * Settings from the user's file and the project's: in `ask` and `sources` the project's win, and
 * in the lists of skills both count. What neither says is inherited, except the skills they moved
 * to another list. A skill is in one list only: always goes before everAsk, and that before
 * essentials.
 */
function resolve(
  inherited: Settings,
  user: Partial<Settings>,
  project: Partial<Settings>,
): Settings {
  const sources = project.sources ?? user.sources ?? inherited.sources;
  const unknown = sources.find((source) => !SOURCES.includes(source));
  if (unknown) {
    throw new Error(`Loadken: unknown source "${unknown}". Available: ${SOURCES.join(", ")}`);
  }
  const said = (list: "always" | "everAsk" | "essentials") =>
    user[list] || project[list] ? [...(user[list] ?? []), ...(project[list] ?? [])] : null;
  const lists = {
    always: said("always"),
    everAsk: said("everAsk"),
    essentials: said("essentials"),
  };
  const named = Object.values(lists).flatMap((names) => names ?? []);
  const inList = (list: keyof typeof lists, taken: string[]) => {
    const names = lists[list] ?? inherited[list].filter((name) => !named.includes(name));
    return [...new Set(names)].filter((name) => !taken.includes(name));
  };
  const always = inList("always", []);
  const everAsk = inList("everAsk", always);
  const essentials = inList("essentials", [...always, ...everAsk]);
  return { ask: project.ask ?? user.ask ?? inherited.ask, sources, always, everAsk, essentials };
}

/** An agent can have any name, "constructor" too: only the file's own keys count. */
const skillSet = ({ skillSets }: ConfigFile, agent: string): Partial<Settings> =>
  (skillSets && Object.hasOwn(skillSets, agent) && skillSets[agent]) || {};

/** The settings for `agent`: its skill set, when it has one, over the general settings. */
export function mergeConfig(user: ConfigFile, project: ConfigFile, agent?: string): Config {
  const general = resolve(DEFAULTS, user, project);
  // All of them, used or not: a mistake in one shows before its agent runs.
  const sets = new Map(
    [user, project]
      .flatMap(({ skillSets }) => Object.keys(skillSets ?? {}))
      .map((name) => [name, resolve(general, skillSet(user, name), skillSet(project, name))]),
  );
  const own = agent === undefined ? undefined : sets.get(agent);
  return { ...(own ?? general), agent: own && agent ? agent : null, skillSets: [...sets.keys()] };
}

export const loadConfig = (cwd: string, agent?: string): Config =>
  mergeConfig(readUserConfig(), readProjectConfig(cwd), agent);

function save(path: string, changes: ConfigFile) {
  const config = { ...read(path), ...changes };
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

export const saveProjectConfig = (cwd: string, changes: ConfigFile) =>
  save(projectFile(cwd), changes);

/** Settings for all the user's projects, in their home folder. */
export const saveUserConfig = (changes: ConfigFile) => save(userFile(), changes);
