import { expect, test } from "bun:test";
import pkg from "../package.json" with { type: "json" };
import { box } from "../src/ui.ts";
import { isNewer, updateLines } from "../src/update.ts";

test("compares versions, prereleases included", () => {
  expect(isNewer("0.1.0-alpha.7", "0.1.0-alpha.6")).toBe(true);
  expect(isNewer("0.1.0-alpha.10", "0.1.0-alpha.9")).toBe(true);
  expect(isNewer("0.1.0", "0.1.0-alpha.9")).toBe(true);
  expect(isNewer("0.2.0-alpha.1", "0.1.0")).toBe(true);
  expect(isNewer("0.1.0-alpha.6", "0.1.0-alpha.6")).toBe(false);
  expect(isNewer("0.1.0-alpha.6", "0.1.0-alpha.7")).toBe(false);
  expect(isNewer("0.1.0-alpha.9", "0.1.0")).toBe(false);
});

test("frames the new version, with how to update and what changed", () => {
  const rows = box(updateLines("0.1.0-alpha.99")).map((row) => Bun.stripANSI(row));
  const text = rows.join("\n");
  expect(text).toContain(`Loadken 0.1.0-alpha.99 is out · you have ${pkg.version}`);
  expect(text).toContain("npx loadken@alpha");
  expect(text).toContain("/changelog");
  // Every row is as wide as the frame, and fits where an agent indents it in 80 columns.
  const widths = new Set(rows.map((row) => row.length));
  expect(widths.size).toBe(1);
  expect(Math.max(...widths)).toBeLessThanOrEqual(74);
  // A release is not under the alpha tag.
  expect(updateLines("0.1.0").join()).toContain("npx loadken@latest");
});
