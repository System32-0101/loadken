import { expect, test } from "bun:test";
import { type Technology, technologies } from "../src/index.ts";

test("implied technologies exist", () => {
  const all: Record<string, Technology> = technologies;
  for (const { implies = [] } of Object.values(all)) {
    for (const id of implies) expect(all).toHaveProperty(id);
  }
});
