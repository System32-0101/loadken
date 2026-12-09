import { expect, test } from "bun:test";
import { recommend } from "../src/hook.ts";

const skill = (name: string, description = `Helps with ${name}`) => ({
  id: `skill:${name}`,
  description,
  path: `.claude/skills/${name}/SKILL.md`,
  scope: "project" as const,
});

test("lists each skill with what it does and where its file is", () => {
  const text = recommend({ always: [], suggested: [skill("vitest"), skill("tdd")], ask: false });
  expect(text.split("\n")).toEqual([
    "Loadken: installed skills that fit this project and request.",
    "- vitest: Helps with vitest (.claude/skills/vitest/SKILL.md)",
    "- tdd: Helps with tdd (.claude/skills/tdd/SKILL.md)",
    "If one of them would help with this request, read its file before you start. Ignore the rest.",
  ]);
});

test("warns, without forbidding, about skills for an alternative to the project's stack", () => {
  const text = recommend({
    always: [],
    suggested: [skill("vitest")],
    excluded: [skill("jest-testing")],
    ask: false,
  });
  expect(text).toContain(
    "Loadken: jest-testing seems made for an alternative to what this project uses, so probably not for this request. Use it only if the request or the code shows otherwise.",
  );
});
