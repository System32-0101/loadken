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

test("offers the essentials before the suggested skills, with one question for all", () => {
  const text = recommend({
    always: [],
    essentials: [skill("prompt-enhancer")],
    suggested: [skill("vitest")],
    ask: true,
  });
  const lines = text.split("\n");
  expect(lines.slice(0, 4)).toEqual([
    "Loadken: essential skills the user chose for any project. When one fits this request, put it first.",
    "- prompt-enhancer: Helps with prompt-enhancer (.claude/skills/prompt-enhancer/SKILL.md)",
    "Loadken: installed skills that fit this project and request.",
    "- vitest: Helps with vitest (.claude/skills/vitest/SKILL.md)",
  ]);
  expect(lines.filter((line) => line.includes("ask the user which ones"))).toHaveLength(1);
});

test("with only essentials, it does not say that no installed skill fits", () => {
  const text = recommend({
    always: [],
    essentials: [skill("prompt-enhancer")],
    suggested: [],
    ask: true,
    search: "loadken search",
  });
  expect(text).not.toContain("no installed skill fits");
  expect(text).toContain("ask the user which ones");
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
