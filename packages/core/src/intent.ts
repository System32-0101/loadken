import { type Intent, intents, normalize, technologies, wordPattern } from "@loadken/taxonomy";

const intentPatterns = Object.entries(intents).map(
  ([intent, words]) => [intent as Intent, wordPattern(words)] as const,
);
const technologyPatterns = Object.values(technologies).flatMap((technology) =>
  "intents" in technology ? [[technology.intents, wordPattern(technology.aliases)] as const] : [],
);

/** What a prompt is about. Each distinct clue halves the remaining doubt: 0.5, 0.75, 0.875... */
export function classifyIntents(prompt: string): Partial<Record<Intent, number>> {
  const text = normalize(prompt);
  const clues = new Map<Intent, Set<string>>();
  const add = (intent: Intent, matches: string[]) => {
    for (const match of matches) clues.set(intent, (clues.get(intent) ?? new Set()).add(match));
  };

  for (const [intent, pattern] of intentPatterns) add(intent, text.match(pattern) ?? []);
  for (const [related, pattern] of technologyPatterns) {
    const matches = text.match(pattern) ?? [];
    for (const intent of related) add(intent, matches);
  }

  return Object.fromEntries([...clues].map(([intent, found]) => [intent, 1 - 0.5 ** found.size]));
}
