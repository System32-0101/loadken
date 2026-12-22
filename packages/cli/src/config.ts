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

export interface Config {
  /** Ask which suggested skills to use. When false, the agent chooses. */
  ask: boolean;
  /** Where suggestions come from. */
  sources: readonly Source[];
  /** Skills to use in every request, without asking. */
  always: string[];
  /** Essential skills: offered before the other suggestions when they fit the request. */
  essentials: string[];
}

const projectFile = (cwd: string) => join(cwd, "loadken.json");

function read(path: string): Partial<Config> {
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

/** The project's settings win over the user's, and both lists of skills count. */
export function loadConfig(cwd: string): Config {
  const user = readUserConfig();
  const project = readProjectConfig(cwd);
  const sources = project.sources ?? user.sources ?? DEFAULT_SOURCES;
  const unknown = sources.find((source) => !SOURCES.includes(source));
  if (unknown) {
    throw new Error(`Loadken: unknown source "${unknown}". Available: ${SOURCES.join(", ")}`);
  }
  const always = [...new Set([...(user.always ?? []), ...(project.always ?? [])])];
  const essentials = [...(user.essentials ?? []), ...(project.essentials ?? [])];
  return {
    ask: project.ask ?? user.ask ?? true,
    sources,
    always,
    // An essential set to "always" is used without asking, so it is not offered as well.
    essentials: [...new Set(essentials)].filter((name) => !always.includes(name)),
  };
}

function save(path: string, changes: Partial<Config>) {
  const config = { ...read(path), ...changes };
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

export const saveProjectConfig = (cwd: string, changes: Partial<Config>) =>
  save(projectFile(cwd), changes);

/** Settings for all the user's projects, in their home folder. */
export const saveUserConfig = (changes: Partial<Config>) => save(userFile(), changes);
