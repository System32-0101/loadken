import { expect, test } from "bun:test";
import { adapterFor } from "../src/adapters.ts";

const antigravity = adapterFor("antigravity");
const answer = { context: "Loadken: installed skills…", message: "Loadken · react-forms" };

// As Antigravity sends them: Karlos's capture with 0.1.0-alpha.7, and antigravity.google/docs/hooks.
const common = {
  conversationId: "ec33ebf9-0000",
  workspacePaths: ["/workspace/project"],
  transcriptPath: "/tmp/transcript.jsonl",
  artifactDirectoryPath: "/tmp/artifacts",
  modelName: "gemini-3.6-flash-medium",
  cwd: "/workspace/project",
};

test("Antigravity: its first model call of a turn is the prompt, the later ones are not", () => {
  const input = {
    ...common,
    hookEventName: "PreInvocation",
    lastUserInput: "Fix the failing unit test",
    initialNumSteps: 10,
  };
  expect(antigravity.parse({ ...input, invocationNum: 0 })).toEqual({
    kind: "prompt",
    prompt: "Fix the failing unit test",
    cwd: "/workspace/project",
    replayed: false,
  });
  expect(antigravity.parse({ ...input, invocationNum: 3 })).toBeNull();
});

test("Antigravity: a session start has no source, and an empty cwd falls back to the workspace", () => {
  expect(
    antigravity.parse({ ...common, cwd: "", hookEventName: "SessionStart", lastUserInput: "" }),
  ).toEqual({ kind: "start", prompt: "", cwd: "/workspace/project", replayed: false });
  expect(antigravity.parse({ ...common, hookEventName: "PostToolUse" })).toBeNull();
});

test("Antigravity: the answer has only injectSteps, or nothing, as strict protojson wants", () => {
  const event = antigravity.parse({ ...common, hookEventName: "PreInvocation", invocationNum: 0 });
  const output = JSON.parse(antigravity.render(event, answer));
  // A root key it does not know, such as hookSpecificOutput, makes it drop the whole answer.
  expect(Object.keys(output)).toEqual(["injectSteps"]);
  expect(output).toEqual({
    injectSteps: [
      {
        systemMessage: {
          systemMessage: answer.context,
          metadata: { user_markdown: answer.message },
        },
      },
    ],
  });
  expect(antigravity.render(event, { context: answer.context, message: "" })).toBe(
    JSON.stringify({ injectSteps: [{ systemMessage: { systemMessage: answer.context } }] }),
  );
  expect(antigravity.render(event, { context: "", message: answer.message })).toBe("{}");
  expect(antigravity.render(null, answer)).toBe("{}");
});

test("announces a new version as each agent shows it: a box in plain text, or a Markdown quote", () => {
  // The box starts on a line of its own, after the hook's name.
  expect(adapterFor().announce("0.1.0-alpha.99")).toStartWith("\n╭");
  expect(antigravity.announce("0.1.0-alpha.99")).toStartWith("> **Loadken 0.1.0-alpha.99 is out**");
});

test("Claude Code and Codex keep their contract", () => {
  const claude = adapterFor();
  expect(adapterFor("codex")).toBe(claude);
  const start = claude.parse({ hook_event_name: "SessionStart", source: "resume", cwd: "/p" });
  expect(start).toEqual({
    kind: "start",
    prompt: "",
    cwd: "/p",
    replayed: true,
    subagent: false,
  });
  expect(JSON.parse(claude.render(start, answer))).toEqual({
    systemMessage: answer.message,
    hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: answer.context },
  });
  const prompt = claude.parse({ prompt: "Gracias", cwd: "/p" });
  expect(claude.render(prompt, { context: "", message: "Loadken · x" })).toBe("");
  expect(() => adapterFor("cursor")).toThrow("Unknown agent: cursor");
});

test("Claude Code and Codex: tells the agent of a session from a subagent, by its agent_id", () => {
  const claude = adapterFor();
  const named = { agent_type: "backend", cwd: "/p" };
  // claude --agent backend
  const session = { ...named, hook_event_name: "SessionStart", source: "startup" };
  expect(claude.parse(session)).toMatchObject({ kind: "start", agent: "backend", subagent: false });
  const prompt = { ...named, hook_event_name: "UserPromptSubmit", prompt: "Add a form" };
  expect(claude.parse(prompt)).toMatchObject({ kind: "prompt", agent: "backend", subagent: false });
  expect(claude.parse({ ...prompt, agent_id: "a1" })).toMatchObject({
    kind: "prompt",
    agent: "backend",
    subagent: true,
  });

  const start = claude.parse({ ...named, hook_event_name: "SubagentStart", agent_id: "a1" });
  expect(start).toEqual({
    kind: "start",
    prompt: "",
    cwd: "/p",
    replayed: false,
    agent: "backend",
    subagent: true,
  });
  expect(JSON.parse(claude.render(start, answer))).toEqual({
    systemMessage: answer.message,
    hookSpecificOutput: { hookEventName: "SubagentStart", additionalContext: answer.context },
  });
  expect(claude.render(start, { context: "", message: "" })).toBe("");
});
