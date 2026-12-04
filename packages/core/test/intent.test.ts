import { expect, test } from "bun:test";
import { classifyIntents } from "../src/index.ts";

test("finds several intents, with accents or without", () => {
  const withAccents = classifyIntents("Implementa autenticación JWT");
  expect(Object.keys(withAccents).sort()).toEqual(["backend", "security"]);
  expect(classifyIntents("implementa autenticacion jwt")).toEqual(withAccents);
});

test("more clues give more confidence", () => {
  expect(classifyIntents("Fix the sitemap").seo).toBe(0.5);
  expect(classifyIntents("Fix the sitemap for Google").seo).toBe(0.75);
});

test("finds nothing in small talk", () => {
  expect(classifyIntents("Thanks, undo that")).toEqual({});
});
