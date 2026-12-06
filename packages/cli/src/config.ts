import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const SOURCES = ["project", "computer", "skills.sh"] as const;
export type Source = (typeof SOURCES)[number];

export interface Config {
  /** Ask which suggested skills to use. When false, the agent chooses. */
  ask: boolean;
  /** Where suggestions come from. */
  sources: readonly Source[];
  /** Skills to use in every request, without asking. */
  always: string[];
}

const projectFile = (cwd: string) => join(cwd, "loadken.json");

function read(path: string): Partial<Config> {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Loadken: ${path} is not valid JSON`);
  }
}

export const readUserConfig = () => read(join(homedir(), ".loadken.json"));
export const readProjectConfig = (cwd: string) => read(projectFile(cwd));
export const hasProjectConfig = (cwd: string) => existsSync(projectFile(cwd));

/** The project's settings win over the user's, and both lists of skills count. */
export function loadConfig(cwd: string): Config {
  const user = readUserConfig();
  const project = readProjectConfig(cwd);
  const sources = project.sources ?? user.sources ?? SOURCES;
  const unknown = sources.find((source) => !SOURCES.includes(source));
  if (unknown) {
    throw new Error(`Loadken: unknown source "${unknown}". Available: ${SOURCES.join(", ")}`);
  }
  return {
    ask: project.ask ?? user.ask ?? true,
    sources,
    always: [...(user.always ?? []), ...(project.always ?? [])],
  };
}

export function saveProjectConfig(cwd: string, changes: Partial<Config>) {
  const config = { ...readProjectConfig(cwd), ...changes };
  writeFileSync(projectFile(cwd), `${JSON.stringify(config, null, 2)}\n`);
}
