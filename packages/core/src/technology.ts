import { normalize, type Technology, technologies, wordPattern } from "@kynter/taxonomy";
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
  return new Set(used);
}

/** Whether a technology has alternatives, so it only makes sense in projects that use it. */
export const hasAlternatives = (id: string) => all[id]?.slot !== undefined;
