import { expect, test } from "bun:test";
import { catalogText, recommend, session } from "../src/hook.ts";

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
    "If one of the essential or suggested skills would help with this request, read its file before you start. Ignore the others.",
  ]);
});

test("always-on skills are already chosen: the question is only about the others", () => {
  const text = recommend({
    always: [skill("caveman")],
    suggested: [skill("vitest")],
    ask: true,
  });
  expect(text).toContain("They are already chosen, so don't ask about them");
  expect(text).not.toContain("unless you already did");
  expect(text).toContain("If any of the essential or suggested skills would help");
});

test("a session opens with the always-on skills' instructions, in the user's order", () => {
  const text = session([
    { name: "caveman", path: "/c/SKILL.md", text: "Talk short." },
    { name: "prompt-enhancer", path: "/p/SKILL.md", text: "Rewrite the prompt." },
  ]);
  expect(text.split("\n")).toEqual([
    "Loadken: the user wants these skills in every request of this session. They are already chosen, so don't ask about them: follow their instructions from the first prompt on.",
    '<skill name="caveman" path="/c/SKILL.md">',
    "Talk short.",
    "</skill>",
    '<skill name="prompt-enhancer" path="/p/SKILL.md">',
    "Rewrite the prompt.",
    "</skill>",
  ]);
  expect(session([])).toBe("");
});

test("skills too long for the agent's limit are listed by path, to read", () => {
  const text = session([
    { name: "short", path: "/s/SKILL.md", text: "Be brief." },
    { name: "huge", path: "/h/SKILL.md", text: "x".repeat(20_000) },
  ]);
  expect(text.length).toBeLessThan(10_000);
  expect(text).toContain("Be brief.");
  expect(text).toContain("too long to include here");
  expect(text).toContain("- huge (/h/SKILL.md)");
});

test("offers the essentials before the suggested skills, with one question for all", () => {
  const text = recommend({
    always: [],
    essentials: [skill("prompt-enhancer")],
    suggested: [skill("vitest")],
    ask: true,
  });
  const lines = text.split("\n");
  // The session start described the essentials: prompts only name them.
  expect(lines.slice(0, 4)).toEqual([
    "Loadken: essential skills the user chose for any project, described at the start of the session. When one fits this request, put it first.",
    "- prompt-enhancer (.claude/skills/prompt-enhancer/SKILL.md)",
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

test("the catalog of skills that fit stays within the agent's limit, by name when it must", () => {
  const many = Array.from({ length: 300 }, (_, i) => skill(`skill-${i}`, "x".repeat(500)));
  const text = catalogText(many.slice(0, 40), [], 9000);
  expect(text.length).toBeLessThanOrEqual(9000);
  expect(text).toContain("- skill-0: xxx");
  // Too many for descriptions: names and files only.
  const bare = catalogText(many, [], 9000);
  expect(bare.length).toBeLessThanOrEqual(9000);
  expect(bare).toContain("- skill-0 (.claude/skills/skill-0/SKILL.md)");
  expect(catalogText([], many, 9000)).toBe("");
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

test("ever-ask skills go in the one question with the others, first, and it can be the last one", () => {
  const text = recommend({
    always: [],
    everAsk: [skill("graphify")],
    essentials: [skill("tdd")],
    suggested: [skill("vitest")],
    ask: true,
  });
  const lines = text.split("\n");
  // The session start described them: prompts only name them.
  expect(lines.slice(0, 2)).toEqual([
    "Loadken: ever-ask skills, described at the start of the session. The user wants to be asked about them in every request.",
    "- graphify (.claude/skills/graphify/SKILL.md)",
  ]);
  const questions = lines.filter((line) => line.includes("your first step is to ask"));
  expect(questions).toHaveLength(1);
  expect(questions[0]).toContain("think the ever-ask skills won't help");
  expect(questions[0]).toContain(
    'first all the ever-ask skills, then the essential or suggested ones that would help with this request, then "Not this time" if there is room, and always last "Don\'t ask again this session"',
  );
  // It says what it does: no question about any skill after it.
  expect(questions[0]).toContain("don't ask about skills again");
  expect(questions[0]).toContain("suggested skill that would help without asking");
  // The hook also runs for messages nobody typed, where a question would wait for no one.
  expect(questions[0]).toContain("or didn't type this message");
  // The essentials don't go first in this question.
  expect(text).not.toContain("put it first");
  // What was said about the others must not stop the question about these.
  expect(text).not.toContain("Don't ask again about skills the user already chose or declined");
  expect(text).toContain('header "Loadken"');
});

test("when the agent chooses, the question is only about the ever-ask skills", () => {
  const text = recommend({
    always: [],
    everAsk: [skill("graphify")],
    suggested: [skill("vitest")],
    ask: false,
  });
  const question = text.split("\n").find((line) => line.includes("your first step is to ask"));
  expect(question).toContain(
    'first all the ever-ask skills, then "Not this time" if there is room, and always last',
  );
  expect(question).not.toContain("suggested");
  expect(text).toContain("If one of the essential or suggested skills would help");
  expect(text).toContain('header "Loadken"');
  // Alone, there is nothing for the agent to choose.
  const alone = recommend({
    always: [],
    everAsk: [skill("graphify")],
    suggested: [],
    ask: false,
    search: "loadken search",
  });
  expect(alone).not.toContain("suggested skills");
  expect(alone).not.toContain("no installed skill fits");
  // Once the user stops the questions, neither does the search for new skills ask.
  const stopped = `Unless the user already picked "Don't ask again this session": if this request is`;
  expect(alone).toContain(stopped);
  const search = recommend({ always: [], suggested: [], ask: true, search: "loadken search" });
  expect(search).toContain("\nIf this request is more than a small change");
});
