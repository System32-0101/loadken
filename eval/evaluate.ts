import { join } from "node:path";
import type { Case } from "./cases.ts";
import { catalog as madeUp, type Resource } from "./catalog.ts";
import type { Selector } from "./selector.ts";

const K = 3;

export interface CaseResult {
  id: string;
  selected: string[];
  missing: string[];
  unwanted: string[];
  forbidden: string[];
  /** Share of the required resources in the whole list. Null when the case requires nothing. */
  listed: number | null;
  /** The same within the top 3. */
  recall: number | null;
  reciprocalRank: number | null;
  falsePositives: number;
  tokens: number;
  ms: number;
}

async function evaluateCase(
  select: Selector,
  testCase: Case<string>,
  catalog: readonly Resource[],
): Promise<CaseResult> {
  const start = performance.now();
  const { ids, text } = await select({
    prompt: testCase.prompt,
    projectDir: join(import.meta.dir, "fixtures", testCase.fixture),
    catalog: testCase.installed
      ? catalog.filter(({ id }) => testCase.installed?.includes(id))
      : catalog,
  });
  const ms = performance.now() - start;

  const required: string[] = testCase.required;
  const accepted = [...required, ...(testCase.relevant ?? [])];
  const forbidden: string[] = testCase.forbidden ?? [];
  const top = ids.slice(0, K);
  const firstHit = ids.findIndex((id) => required.includes(id));
  const unwanted = ids.filter((id) => !accepted.includes(id));
  const found = required.filter((id) => top.includes(id)).length;

  return {
    id: testCase.id,
    selected: ids,
    missing: required.filter((id) => !ids.includes(id)),
    unwanted,
    forbidden: ids.filter((id) => forbidden.includes(id)),
    listed: required.length
      ? required.filter((id) => ids.includes(id)).length / required.length
      : null,
    recall: required.length ? found / Math.min(K, required.length) : null,
    reciprocalRank: required.length ? (firstHit < 0 ? 0 : 1 / (firstHit + 1)) : null,
    falsePositives: ids.length ? unwanted.length / ids.length : 0,
    tokens: Math.ceil(text.length / 4),
    ms,
  };
}

const mean = (values: (number | null)[]) => {
  const present = values.filter((value) => value !== null);
  return present.length ? present.reduce((sum, value) => sum + value, 0) / present.length : 0;
};

const p95 = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] ?? 0;

/** Scores a selector on labelled cases, with the made-up catalog unless another is given. */
export async function evaluate(
  select: Selector,
  cases: Case<string>[],
  catalog: readonly Resource[] = madeUp,
) {
  const results: CaseResult[] = [];
  for (const testCase of cases) results.push(await evaluateCase(select, testCase, catalog));

  return {
    results,
    summary: {
      listed: mean(results.map((r) => r.listed)),
      recall: mean(results.map((r) => r.recall)),
      mrr: mean(results.map((r) => r.reciprocalRank)),
      falsePositives: mean(results.map((r) => r.falsePositives)),
      forbidden: mean(results.map((r) => (r.forbidden.length ? 1 : 0))),
      tokens: mean(results.map((r) => r.tokens)),
      p95: p95(results.map((r) => r.ms)),
    },
  };
}
