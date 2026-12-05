import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Resource } from "@kynter/core";
import { readFrontmatter } from "./frontmatter.ts";

export interface LocalSkill extends Resource {
  /** Its SKILL.md file. */
  path: string;
}

const PROJECT_FOLDERS = [".claude/skills", ".agents/skills"];
const USER_FOLDERS = [...PROJECT_FOLDERS, ".codex/skills", ".config/opencode/skills"];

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
      const skill = existsSync(path) ? readFrontmatter(readFileSync(path, "utf8")) : null;
      const id = `skill:${skill?.name}`;
      if (skill && !skills.has(id)) skills.set(id, { id, description: skill.description, path });
    }
  }
  return [...skills.values()];
}
