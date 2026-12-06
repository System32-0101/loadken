import { cases } from "./cases.ts";
import { unseenCases } from "./cases-unseen.ts";
import { evaluate } from "./evaluate.ts";
import { intentScores } from "./intents.ts";
import { keywordSelector, loadkenSelector } from "./selector.ts";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const list = (ids: string[]) => ids.join(", ") || "-";

const { summary: keyword } = await evaluate(keywordSelector, cases);
const { summary: loadken, results } = await evaluate(loadkenSelector, cases);
const { summary: unseen, results: unseenResults } = await evaluate(loadkenSelector, unseenCases);

console.log(`## Evaluation, ${cases.length} cases and ${unseenCases.length} unseen ones

Loadken is tuned on the cases. The unseen ones are its honest score.

| Metric | Keyword search | Loadken | Loadken, unseen |
| --- | --- | --- | --- |
| Required resources in the list | ${percent(keyword.listed)} | ${percent(loadken.listed)} | ${percent(unseen.listed)} |
| Recall@3 | ${percent(keyword.recall)} | ${percent(loadken.recall)} | ${percent(unseen.recall)} |
| MRR | ${keyword.mrr.toFixed(2)} | ${loadken.mrr.toFixed(2)} | ${unseen.mrr.toFixed(2)} |
| Unwanted resources in the list | ${percent(keyword.falsePositives)} | ${percent(loadken.falsePositives)} | ${percent(unseen.falsePositives)} |
| Cases with a forbidden resource | ${percent(keyword.forbidden)} | ${percent(loadken.forbidden)} | ${percent(unseen.forbidden)} |
| Injected tokens, mean (estimated) | ${keyword.tokens.toFixed(0)} | ${loadken.tokens.toFixed(0)} | ${unseen.tokens.toFixed(0)} |

Intent detection, F1: ${intentScores.known.toFixed(2)} on known prompts, ${intentScores.unseen.toFixed(2)} on unseen ones.

| Case | Missing | Unwanted |
| --- | --- | --- |
${[...results, ...unseenResults]
  .filter((r) => r.missing.length || r.forbidden.length)
  .map((r) => `| ${r.id} | ${list(r.missing)} | ${list(r.unwanted)} |`)
  .join("\n")}`);

// Kept out of the report, which has to be identical on every run.
console.error(`\nSelection latency p95: ${loadken.p95.toFixed(2)} ms`);
