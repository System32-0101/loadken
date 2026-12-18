import { expect, test } from "bun:test";
import { isNewer } from "../src/update.ts";

test("compares versions, prereleases included", () => {
  expect(isNewer("0.1.0-alpha.7", "0.1.0-alpha.6")).toBe(true);
  expect(isNewer("0.1.0-alpha.10", "0.1.0-alpha.9")).toBe(true);
  expect(isNewer("0.1.0", "0.1.0-alpha.9")).toBe(true);
  expect(isNewer("0.2.0-alpha.1", "0.1.0")).toBe(true);
  expect(isNewer("0.1.0-alpha.6", "0.1.0-alpha.6")).toBe(false);
  expect(isNewer("0.1.0-alpha.6", "0.1.0-alpha.7")).toBe(false);
  expect(isNewer("0.1.0-alpha.9", "0.1.0")).toBe(false);
});
