import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Resource } from "@kynter/core";
import { parse } from "yaml";

export interface LocalSkill extends Resource {
  /** Its SKILL.md file. */
  path: string;
}

const PROJECT_FOLDERS = [".claude/skills", ".agents/skills"];
const USER_FOLDERS = [...PROJECT_FOLDERS, ".codex/skills", ".config/opencode/skills"];

function readSkill(path: string): LocalSkill | null {
  const frontmatter = readFileSync(path, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  try {
    const { name, description } = parse(frontmatter ?? "") ?? {};
    return name && description
      ? { id: `skill:${name}`, description: String(description).replace(/\s+/g, " ").trim(), path }
      : null;
  } catch {
    // Someone else's broken skill must not stop the rest.
    return null;
  }
}

/** Skills installed in the project or for the user. The project's win when names repeat. */
export function localSkills(cwd: string): LocalSkill[] {
  const folders = [
    ...PROJECT_FOLDERS.map((folder) => join(cwd, folder)),
    ...USER_FOLDERS.map((folder) => join(homedir(), folder)),
  ];
  const skills = new Map<string, LocalSkill>();
  for (const folder of folders.filter(existsSync)) {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name, "SKILL.md");
      const skill = existsSync(path) ? readSkill(path) : null;
      if (skill && !skills.has(skill.id)) skills.set(skill.id, skill);
    }
  }
  return [...skills.values()];
}
