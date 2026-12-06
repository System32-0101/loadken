import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { type Case, cases } from "./cases.ts";
import { realCases, realUnseenCases } from "./cases-real.ts";
import { unseenCases } from "./cases-unseen.ts";
import { evaluate } from "./evaluate.ts";

const base = { fixture: "nest-mongoose", prompt: "", intents: [] };

const selecting =
  (...ids: string[]) =>
  () => ({ ids, text: "12345678" });

test("scores a selection against its labels", async () => {
  const labelled: Case = {
    ...base,
    id: "a",
    required: ["skill:nestjs-auth", "skill:mongodb-schema"],
    relevant: ["docs:nestjs"],
    forbidden: ["docs:nextjs"],
  };
  const { summary } = await evaluate(
    selecting("docs:nestjs", "skill:nestjs-auth", "docs:nextjs", "skill:mongodb-schema"),
    [labelled],
  );

  // The second required resource is ranked fourth, outside the top 3.
  expect(summary).toMatchObject({
    recall: 0.5,
    mrr: 0.5,
    falsePositives: 0.25,
    forbidden: 1,
    tokens: 2,
  });
});

test("cases that need nothing only count towards false positives", async () => {
  const labelled: Case[] = [
    { ...base, id: "needs-one", required: ["docs:nestjs"] },
    { ...base, id: "needs-none", required: [] },
  ];
  const { summary } = await evaluate(selecting("docs:nestjs"), labelled);

  expect(summary).toMatchObject({ recall: 1, mrr: 1, falsePositives: 0.5 });
});

test("every case has a unique id and an existing fixture", () => {
  const all = [...cases, ...unseenCases, ...realCases, ...realUnseenCases];
  expect(new Set(all.map(({ id }) => id)).size).toBe(all.length);
  for (const { fixture } of all) {
    expect(existsSync(join(import.meta.dir, "fixtures", fixture))).toBe(true);
  }
});
