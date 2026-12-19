import { parse } from "yaml";

/** Name and description of a SKILL.md, or null when it is not a valid skill. */
export function readFrontmatter(skill: string): { name: string; description: string } | null {
  // A byte order mark first, as Windows editors save it, would hide the frontmatter.
  const frontmatter = skill.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/)?.[1];
  try {
    const { name, description } = parse(frontmatter ?? "") ?? {};
    return name && description
      ? { name: String(name), description: String(description).replace(/\s+/g, " ").trim() }
      : null;
  } catch {
    // Someone else's broken skill must not stop the rest.
    return null;
  }
}
