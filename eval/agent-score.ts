/**
 * Scores the runs of eval/agent.ts against the cases: which skills the agent loaded.
 *
 *   bun eval/agent-score.ts none.json alpha5.json new.json
 */
import { readFileSync } from "node:fs";
import type { AgentResult } from "./agent.ts";
import type { Case } from "./cases.ts";
import { otherCases } from "./cases-other.ts";
import { realCases, realUnseenCases } from "./cases-real.ts";

const cases = new Map<string, Case<string>>(
  [...realCases, ...realUnseenCases, ...otherCases].map((testCase) => [testCase.id, testCase]),
);
// Cases never used for tuning: the other stacks' are all unseen.
const unseen = new Set([...realUnseenCases, ...otherCases].map(({ id }) => id));
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const runs = process.argv.slice(2).map((file) => {
  const run: { label: string; results: AgentResult[] } = JSON.parse(readFileSync(file, "utf8"));
  return run;
});

function score(results: AgentResult[]) {
  const scored = results.flatMap((result) => {
    const testCase = cases.get(result.id);
    if (!testCase || result.error) return [];
    const accepted = [...testCase.required, ...(testCase.relevant ?? [])];
    return [
      {
        required: testCase.required.length
          ? testCase.required.filter((id) => result.loaded.includes(id)).length /
            testCase.required.length
          : null,
        anyLoaded: result.loaded.length > 0,
        // Loading nothing when nothing is needed is right; loading anything is not.
        quietWhenNone: testCase.required.length ? null : result.loaded.length === 0,
        unwanted: result.loaded.filter((id) => !accepted.includes(id)).length,
        forbidden: result.loaded.some((id) => (testCase.forbidden ?? []).includes(id)),
        context: result.contextTokens,
        asked: result.offered ? result.offered.length > 0 : null,
        offeredRequired:
          result.offered && testCase.required.length
            ? testCase.required.filter((id) => result.offered?.includes(id)).length /
              testCase.required.length
            : null,
        recommendedRight:
          result.offered && testCase.required.length
            ? testCase.required.includes(result.offered[0] ?? "")
            : null,
      },
    ];
  });
  const present = <T>(values: (T | null)[]) => values.filter((value) => value !== null) as T[];
  return {
    cases: scored.length,
    required: mean(present(scored.map((s) => s.required))),
    anyLoaded: mean(scored.map((s) => (s.anyLoaded ? 1 : 0))),
    quietWhenNone: mean(present(scored.map((s) => s.quietWhenNone)).map((q) => (q ? 1 : 0))),
    unwanted: mean(scored.map((s) => s.unwanted)),
    forbidden: mean(scored.map((s) => (s.forbidden ? 1 : 0))),
    context: mean(scored.map((s) => s.context)),
    errors: results.filter((r) => r.error).length,
    asked: mean(present(scored.map((s) => s.asked)).map((a) => (a ? 1 : 0))),
    offeredRequired: mean(present(scored.map((s) => s.offeredRequired))),
    recommendedRight: mean(present(scored.map((s) => s.recommendedRight)).map((r) => (r ? 1 : 0))),
    askMode: scored.some((s) => s.asked !== null),
  };
}

const groups = [
  ["all", () => true],
  ["tuning", (r: AgentResult) => !unseen.has(r.id)],
  ["unseen", (r: AgentResult) => unseen.has(r.id)],
] as const;

for (const [group, keep] of groups) {
  const rows = runs.map(({ label, results }) => [label, score(results.filter(keep))] as const);
  console.log(`\n### ${group}\n`);
  console.log(`| Metric | ${rows.map(([label]) => label).join(" | ")} |`);
  console.log(`| --- |${" --- |".repeat(rows.length)}`);
  const line = (name: string, show: (s: ReturnType<typeof score>) => string) =>
    console.log(`| ${name} | ${rows.map(([, s]) => show(s)).join(" | ")} |`);
  line("Cases", (s) => String(s.cases));
  line("Required skills the agent loaded", (s) => percent(s.required));
  line("Cases where it loaded any skill", (s) => percent(s.anyLoaded));
  line("Loaded nothing when nothing was needed", (s) => percent(s.quietWhenNone));
  line("Unwanted skills loaded, per case", (s) => s.unwanted.toFixed(2));
  line("Cases with a forbidden skill loaded", (s) => percent(s.forbidden));
  line("Context of the first request, tokens", (s) => s.context.toFixed(0));
  line("Runs with errors", (s) => String(s.errors));
  if (rows.some(([, s]) => s.askMode)) {
    line("With --ask: cases where it asked about skills", (s) => percent(s.asked));
    line("With --ask: required skills among those offered", (s) => percent(s.offeredRequired));
    line("With --ask: the first one offered is required", (s) => percent(s.recommendedRight));
  }
}

console.log("\n### Per case\n");
console.log(`| Case | ${runs.map(({ label }) => label).join(" | ")} |`);
console.log(`| --- |${" --- |".repeat(runs.length)}`);
for (const id of cases.keys()) {
  const cells = runs.map(({ results }) => {
    const result = results.find((r) => r.id === id);
    return result ? result.loaded.map((s) => s.replace("skill:", "")).join(", ") || "-" : "";
  });
  if (cells.some(Boolean)) console.log(`| ${id} | ${cells.join(" | ")} |`);
}
