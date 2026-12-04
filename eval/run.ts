import { cases } from "./cases.ts";
import { evaluate } from "./evaluate.ts";
import { intentScores } from "./intents.ts";
import { keywordSelector } from "./selector.ts";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const list = (ids: string[]) => ids.join(", ") || "-";

const { results, summary } = await evaluate(keywordSelector, cases);

console.log(`## Evaluation: keyword baseline, ${cases.length} cases

| Metric | Value |
| --- | --- |
| Recall@3 | ${percent(summary.recall)} |
| MRR | ${summary.mrr.toFixed(2)} |
| False positives | ${percent(summary.falsePositives)} |
| Cases with a forbidden resource | ${percent(summary.forbidden)} |
| Injected tokens, mean (estimated) | ${summary.tokens.toFixed(0)} |

Intent detection, F1: ${intentScores.known.toFixed(2)} on known prompts, ${intentScores.unseen.toFixed(2)} on unseen ones.

| Case | Missing from top 3 | Unwanted |
| --- | --- | --- |
${results
  .filter((r) => r.missing.length || r.unwanted.length)
  .map((r) => `| ${r.id} | ${list(r.missing)} | ${list(r.unwanted)} |`)
  .join("\n")}`);

// Kept out of the report, which has to be identical on every run.
console.error(`\nSelection latency p95: ${summary.p95.toFixed(2)} ms`);
