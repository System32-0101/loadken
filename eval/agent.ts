/**
 * Asks a real agent, Claude Code, to start each case, and records which skills it loads.
 * Every skill of the real catalog is installed in a throwaway copy of the fixture; Loadken's hook
 * runs only when --hook gives its command. The agent is stopped after a few tool calls: what it
 * loads before it starts the task is what counts.
 *
 * With --ask, Loadken's default, the agent asks the user which skills to use: the run stops at that
 * question and records the skills it offers, the recommended one first.
 *
 *   bun eval/agent.ts --label new --hook "bun packages/cli/src/main.ts hook" --out results.json
 *   bun eval/agent.ts --label none --out results.json
 *
 * It spends tokens of the account Claude Code is signed in with.
 */
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Case } from "./cases.ts";
import { otherCases } from "./cases-other.ts";
import { realCases, realUnseenCases } from "./cases-real.ts";
import { otherCatalog } from "./catalog-other.ts";
import { realCatalog } from "./catalog-real.ts";

const { values } = parseArgs({
  options: {
    label: { type: "string", default: "run" },
    hook: { type: "string" },
    out: { type: "string" },
    model: { type: "string", default: "sonnet" },
    cases: { type: "string" },
    /** "other": projects with no package.json, with the skills for their stacks too. */
    set: { type: "string", default: "real" },
    parallel: { type: "string", default: "3" },
    "max-tools": { type: "string", default: "4" },
    ask: { type: "boolean", default: false },
  },
});

const MAX_TOOLS = Number(values["max-tools"]);
const TIMEOUT_MS = 180_000;
const isOther = values.set === "other";
const all: Case<string>[] = isOther ? otherCases : [...realCases, ...realUnseenCases];
const catalog: readonly { id: string; description: string }[] = isOther
  ? [...realCatalog, ...otherCatalog]
  : realCatalog;
const chosen = values.cases?.split(",");
const cases = chosen ? all.filter(({ id }) => chosen.includes(id)) : all;

export interface AgentResult {
  id: string;
  loaded: string[];
  tools: string[];
  /** Input tokens of the first request, cache included: the context the hook adds shows here. */
  contextTokens: number;
  /** With --ask: the skills the agent offers the user, the recommended one first. */
  offered?: string[];
  error?: string;
}

/** A copy of the fixture with the case's skills installed and, when given, Loadken's hook. */
function prepare(testCase: Case<string>): string {
  const dir = mkdtempSync(join(tmpdir(), "loadken-agent-"));
  cpSync(join(import.meta.dir, "fixtures", testCase.fixture), dir, { recursive: true });
  const installed = testCase.installed
    ? catalog.filter(({ id }) => testCase.installed?.includes(id))
    : catalog;
  for (const { id, description } of installed) {
    const name = id.replace("skill:", "");
    mkdirSync(join(dir, ".claude/skills", name), { recursive: true });
    writeFileSync(
      join(dir, ".claude/skills", name, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${name}\n\nFollow the usual good practice for this topic.\n`,
    );
  }
  writeFileSync(
    join(dir, "loadken.json"),
    JSON.stringify({ sources: ["project"], ask: values.ask }),
  );
  if (values.hook) {
    const command = { type: "command", command: values.hook, timeout: 10 };
    // Both hooks, as Loadken connects them since 0.1.0-alpha.7: what the session start says counts.
    writeFileSync(
      join(dir, ".claude/settings.json"),
      JSON.stringify({
        hooks: {
          UserPromptSubmit: [{ hooks: [command] }],
          SessionStart: [{ matcher: "startup|clear|compact", hooks: [command] }],
        },
      }),
    );
  }
  return dir;
}

const names = catalog.map(({ id }) => id.replace("skill:", ""));
const nameIn = (text: string) =>
  names
    .map((name) => [name, text.search(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "i"))] as const)
    .filter(([, at]) => at >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => `skill:${name}`);

/** The skills a question offers, in the order of its options. */
function offeredIn(input: {
  questions?: { options?: { label?: string; description?: string }[] }[];
}) {
  const options = (input.questions ?? []).flatMap(({ options = [] }) => options);
  const found = options.flatMap(
    ({ label = "", description = "" }) => nameIn(label)[0] ?? nameIn(description)[0] ?? [],
  );
  return [...new Set(found)];
}

const skillIn = (path: string) =>
  path.replaceAll("\\", "/").match(/skills\/([^/]+)\/SKILL\.md$/i)?.[1];

function run(testCase: Case<string>): Promise<AgentResult> {
  const dir = prepare(testCase);
  const result: AgentResult = { id: testCase.id, loaded: [], tools: [], contextTokens: 0 };
  const tools = `Skill,Read,Glob,Grep${values.ask ? ",AskUserQuestion" : ""}`;
  let said = "";
  const args = [
    "-p",
    testCase.prompt,
    "--model",
    values.model,
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--tools",
    tools,
    "--allowedTools",
    tools,
    "--no-session-persistence",
    "--output-format",
    "stream-json",
    "--verbose",
  ];
  return new Promise((done) => {
    const child = spawn("claude", args, { cwd: dir, shell: false });
    let stopped = false;
    // Stops the agent; the folder goes once it has exited, since Windows keeps it busy until then.
    const finish = (error?: string) => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      if (error) result.error = error;
      if (child.exitCode === null) child.kill();
      else close();
    };
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      stopped = true;
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      done(result);
    };
    const timer = setTimeout(() => finish("timeout"), TIMEOUT_MS);
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        let event: {
          type?: string;
          message?: { usage?: Record<string, number>; content?: Record<string, unknown>[] };
        };
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (event.type === "result") {
          // An agent without the question tool asks in plain text.
          if (values.ask && !result.offered) result.offered = nameIn(said);
          return finish();
        }
        if (event.type !== "assistant") continue;
        const usage = event.message?.usage;
        if (usage && !result.contextTokens) {
          result.contextTokens =
            (usage.input_tokens ?? 0) +
            (usage.cache_read_input_tokens ?? 0) +
            (usage.cache_creation_input_tokens ?? 0);
        }
        for (const block of event.message?.content ?? []) {
          if (block.type === "text") said += String(block.text ?? "");
          if (block.type !== "tool_use") continue;
          if (block.name === "AskUserQuestion") {
            result.offered = offeredIn(block.input as Parameters<typeof offeredIn>[0]);
            result.tools.push("AskUserQuestion");
            return finish();
          }
          const input = (block.input ?? {}) as Record<string, string>;
          const skill =
            block.name === "Skill"
              ? input.skill?.replace(/^.*:/, "")
              : block.name === "Read"
                ? skillIn(input.file_path ?? "")
                : undefined;
          result.tools.push(skill ? `${block.name}:${skill}` : String(block.name));
          if (skill && !result.loaded.includes(`skill:${skill}`))
            result.loaded.push(`skill:${skill}`);
          if (result.tools.length >= MAX_TOOLS) return finish();
        }
      }
    });
    child.on("close", close);
    child.on("error", (error) => {
      result.error = String(error);
      close();
    });
  });
}

const results: AgentResult[] = [];
const queue = [...cases];
await Promise.all(
  Array.from({ length: Number(values.parallel) }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const result = await run(next);
      results.push(result);
      console.error(
        `${values.label} ${result.id}: ${result.loaded.join(", ") || "-"}${result.offered ? ` offered: ${result.offered.join(", ") || "-"}` : ""} [${result.tools.join(" ")}]${result.error ? ` ${result.error}` : ""}`,
      );
    }
  }),
);

const output = { label: values.label, model: values.model, results };
if (values.out) writeFileSync(resolve(values.out), JSON.stringify(output, null, 2));
else console.log(JSON.stringify(output, null, 2));
