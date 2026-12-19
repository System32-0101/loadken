import { normalize, type Technology, technologies, wordPattern } from "@loadken/taxonomy";
import type { ProjectProfile } from "./profile.ts";

const all: Record<string, Technology> = technologies;
const patterns = Object.entries(all).map(
  ([id, { aliases }]) => [id, wordPattern(aliases)] as const,
);

/** Technologies a text names. */
export function technologiesIn(text: string): string[] {
  const normalized = normalize(text);
  return patterns.filter(([, pattern]) => normalized.search(pattern) >= 0).map(([id]) => id);
}

/** Technologies a project uses. */
export function projectTechnologies({ dependencies, signals }: ProjectProfile): Set<string> {
  const used = Object.entries(all)
    .filter(
      ([id, { packages = [] }]) => signals.includes(id) || packages.some((p) => p in dependencies),
    )
    .flatMap(([id, { implies = [] }]) => [id, ...implies]);
  // npm dependencies make it a JavaScript project, so skills for other languages are left out.
  if (Object.keys(dependencies).length) used.push("javascript");
  return new Set(used);
}

/**
 * Technologies with alternatives that a text names: what it says only helps projects that use them.
 * "React Native" is not about React in general, so implied technologies do not count.
 */
export function stackOf(text: string): string[] {
  const named = technologiesIn(text);
  const implied = new Set(named.flatMap((id) => all[id]?.implies ?? []));
  return named.filter((id) => all[id]?.slot && !implied.has(id));
}

/** Where a technology fits, when it has alternatives: Jest and Vitest are both unit tests. */
export const slotOf = (id: string) => all[id]?.slot;

/**
 * Whether Loadken knows a project's language and nothing more, as in a Django or Go project: it
 * cannot tell Django skills from FastAPI ones, and the agent chooses better than its ranking
 * (eval/agent.ts --set other). Not with no language known, where no skill would be left out, nor
 * in a Node project with no known framework: neither was measured.
 */
export const knowsOnlyLanguage = (technologies: Set<string>) =>
  technologies.size > 0 &&
  !technologies.has("javascript") &&
  [...technologies].every((id) => slotOf(id) === "language");
