import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Resource } from "@loadken/core";
import { readFrontmatter } from "./frontmatter.ts";

export interface LocalSkill extends Resource {
  /** Its SKILL.md file. */
  path: string;
  /** Installed in the project or for every project on the computer. */
  scope: "project" | "computer";
}

const PROJECT_FOLDERS = [".claude/skills", ".agents/skills"];
const COMPUTER_FOLDERS = [...PROJECT_FOLDERS, ".codex/skills", ".config/opencode/skills"];

/** Installed skills. The project's win when names repeat. */
export function localSkills(cwd: string): LocalSkill[] {
  const folders = [
    ...PROJECT_FOLDERS.map((folder) => ({ folder: join(cwd, folder), scope: "project" as const })),
    ...COMPUTER_FOLDERS.map((folder) => ({
      folder: join(homedir(), folder),
      scope: "computer" as const,
    })),
  ];
  const skills = new Map<string, LocalSkill>();
  for (const { folder, scope } of folders.filter(({ folder }) => existsSync(folder))) {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name, "SKILL.md");
      const skill = existsSync(path) ? readFrontmatter(readFileSync(path, "utf8")) : null;
      const id = `skill:${skill?.name}`;
      if (skill && !skills.has(id)) {
        skills.set(id, { id, description: skill.description, path, scope });
      }
    }
  }
  return [...skills.values()];
}
