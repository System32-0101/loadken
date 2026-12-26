/**
 * What each agent sends to `loadken hook` and what it reads back. The engine in hook.ts sees only
 * the normalized event and answers with plain text, so a new agent needs only an adapter here.
 */

import { box } from "./ui.ts";
import { updateLines, updateQuote } from "./update.ts";

/** A hook event, the same for every agent. */
export interface HookEvent {
  /** The start of a session or of a subagent, or a prompt just sent to it. */
  kind: "start" | "prompt";
  prompt: string;
  cwd: string;
  /** The agent replays the session's transcript, with what Loadken said when it began. */
  replayed: boolean;
  /** The agent's name, when it says it: a session's, with `claude --agent`, or a subagent's. */
  agent?: string;
  /** It comes from a subagent, which can't ask the user anything. */
  subagent?: boolean;
}

/** What Loadken has to say: text for the agent, and a line for the user. Either may be empty. */
export interface Answer {
  context: string;
  message: string;
}

export interface Adapter {
  /** The event in the agent's input, or null when Loadken has nothing to answer to. */
  parse(input: Record<string, unknown>): HookEvent | null;
  /** What to write to stdout. */
  render(event: HookEvent | null, answer: Answer): string;
  /** How a newer version stands out where the agent shows the message, which goes under it. */
  announce(latest: string): string;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Starts whose transcript the agent replays, with what the hook said when the session began.
 * Hooks connected by 0.1.0-alpha.7 have no matcher, so they still run then.
 */
const REPLAYED = ["resume", "fork"];

/**
 * Claude Code and Codex: SessionStart, SubagentStart and UserPromptSubmit, snake_case in,
 * hookSpecificOutput out. Both send agent_id only from a subagent. In agent_type, the name, Claude
 * Code also says the agent of the session; Codex doesn't.
 */
const claudeCode: Adapter = {
  parse: (input) => {
    const start = input.hook_event_name === "SessionStart";
    const subagentStart = input.hook_event_name === "SubagentStart";
    const agent = text(input.agent_type);
    return {
      kind: start || subagentStart ? "start" : "prompt",
      prompt: text(input.prompt),
      cwd: text(input.cwd),
      replayed: start && REPLAYED.includes(text(input.source)),
      ...(agent && { agent }),
      subagent: subagentStart || (!start && Boolean(input.agent_id)),
    };
  },
  render: (event, { context, message }) => {
    if (!event) return "";
    const start = event.subagent ? "SubagentStart" : "SessionStart";
    const hookEventName = event.kind === "start" ? start : "UserPromptSubmit";
    // A prompt with nothing for the agent shows the user nothing either.
    if (!context && (event.kind === "prompt" || !message)) return "";
    return JSON.stringify({
      ...(message && { systemMessage: message }),
      ...(context && { hookSpecificOutput: { hookEventName, additionalContext: context } }),
    });
  },
  // The agent writes the hook's name before the first line: the box starts on the next one.
  announce: (latest) => ["", ...box(updateLines(latest))].join("\n"),
};

/**
 * Antigravity: SessionStart and PreInvocation, camelCase in, strict protojson out. It has no prompt
 * event: PreInvocation runs before each call to the model, and the first of a turn has
 * invocationNum 0. SessionStart runs once, when a conversation opens: after a compaction or on
 * resuming Antigravity sends nothing, and what Loadken injected stays in the conversation's history.
 */
const antigravity: Adapter = {
  parse: (input) => {
    const workspace = Array.isArray(input.workspacePaths) ? text(input.workspacePaths[0]) : "";
    const cwd = text(input.cwd) || workspace;
    if (input.hookEventName === "SessionStart") {
      return { kind: "start", prompt: "", cwd, replayed: false };
    }
    if (input.hookEventName === "PreInvocation" && (input.invocationNum ?? 0) === 0) {
      return { kind: "prompt", prompt: text(input.lastUserInput), cwd, replayed: false };
    }
    return null;
  },
  // Any key Antigravity does not know makes it drop the whole answer without a word: only
  // injectSteps. With nothing to say, an empty object, which is valid JSON.
  render: (event, { context, message }) =>
    JSON.stringify(
      event && context
        ? {
            injectSteps: [
              {
                systemMessage: {
                  systemMessage: context,
                  ...(message && { metadata: { user_markdown: message } }),
                },
              },
            ],
          }
        : {},
    ),
  // It shows Markdown, where the rows of a box would run together. A blank line ends the quote.
  announce: (latest) => `${updateQuote(latest)}\n`,
};

export const ADAPTERS: Record<string, Adapter> = {
  "claude-code": claudeCode,
  codex: claudeCode,
  antigravity,
};

export function adapterFor(agent = "claude-code"): Adapter {
  const adapter = ADAPTERS[agent];
  if (!adapter) {
    throw new Error(`Unknown agent: ${agent}. Available: ${Object.keys(ADAPTERS).join(", ")}`);
  }
  return adapter;
}
