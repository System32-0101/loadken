import { cases } from "./cases.ts";
import { realCases, realUnseenCases } from "./cases-real.ts";
import { unseenCases } from "./cases-unseen.ts";
import { realCatalog } from "./catalog-real.ts";
import { evaluate } from "./evaluate.ts";
import { intentScores } from "./intents.ts";
import { keywordSelector, loadkenSelector } from "./selector.ts";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const list = (ids: string[]) => ids.join(", ") || "-";

const runs = [
  ["Keyword search", await evaluate(keywordSelector, cases)],
  ["Loadken", await evaluate(loadkenSelector, cases)],
  ["Loadken, unseen", await evaluate(loadkenSelector, unseenCases)],
  ["Real skills", await evaluate(loadkenSelector, realCases, realCatalog)],
  ["Real skills, unseen", await evaluate(loadkenSelector, realUnseenCases, realCatalog)],
  // The fair comparison for the column before it: the same prompts and skills.
  ["Keyword search, real unseen", await evaluate(keywordSelector, realUnseenCases, realCatalog)],
] as const;

type Summary = (typeof runs)[number][1]["summary"];
const row = (metric: string, show: (summary: Summary) => string) =>
  `| ${metric} | ${runs.map(([, { summary }]) => show(summary)).join(" | ")} |`;

console.log(`## Evaluation

Loadken is tuned on ${cases.length} cases with made-up skills and ${realCases.length} with real ones from skills.sh. The unseen ones, ${unseenCases.length} and ${realUnseenCases.length}, are never used for tuning: they are its honest score.

| Metric | ${runs.map(([name]) => name).join(" | ")} |
| --- |${" --- |".repeat(runs.length)}
${row("Required resources in the list", (s) => percent(s.listed))}
${row("Recall@3", (s) => percent(s.recall))}
${row("MRR", (s) => s.mrr.toFixed(2))}
${row("Unwanted resources in the list", (s) => percent(s.falsePositives))}
${row("Cases with a forbidden resource", (s) => percent(s.forbidden))}
${row("Injected tokens, mean (estimated)", (s) => s.tokens.toFixed(0))}

Intent detection, F1: ${intentScores.known.toFixed(2)} on known prompts, ${intentScores.unseen.toFixed(2)} on unseen ones.

| Case | Missing | Unwanted |
| --- | --- | --- |
${runs
  .filter(([name]) => !name.startsWith("Keyword"))
  .flatMap(([, { results }]) => results)
  .filter((r) => r.missing.length || r.forbidden.length)
  .map((r) => `| ${r.id} | ${list(r.missing)} | ${list(r.unwanted)} |`)
  .join("\n")}`);

// Kept out of the report, which has to be identical on every run.
console.error(`\nSelection latency p95: ${runs[1][1].summary.p95.toFixed(2)} ms`);
