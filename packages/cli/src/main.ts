#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readJson } from "@loadken/core";
import pkg from "../package.json" with { type: "json" };
import { hook } from "./hook.ts";
import { init } from "./init.ts";
import { search } from "./search.ts";
import { printBox } from "./ui.ts";
import { checkForUpdate, newerVersion, updateLines } from "./update.ts";

const HELP = `Usage: loadken [command] [options]

Without a command, sets Loadken up in this project, or shows and changes its settings.

Commands:
  search <topic> Find skills to install on skills.sh
  hook           Recommend skills for a prompt. Agents run it: it reads JSON from stdin

Options:
  --agents       Agents to connect without asking: claude-code,codex,antigravity
  --global       With --agents: connect them for all your projects, in your home folder
  --agent        With hook: the agent that runs it, claude-code by default
  -v, --version  Print the version
  -h, --help     Show this help`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
      agents: { type: "string" },
      agent: { type: "string" },
      global: { type: "boolean" },
    },
  });
  const [command, ...rest] = positionals;
  const global = values.global ?? false;

  // Only for people: agents run search and the hook, and scripts read the version.
  const latest = process.stdout.isTTY && command !== "hook" ? newerVersion() : null;
  if (latest) printBox(updateLines(latest));

  if (values.version) console.log(pkg.version);
  else if (values.help) console.log(HELP);
  else if (!command) {
    await init(process.cwd(), values.agents?.split(",").filter(Boolean), global);
  } else if (command === "hook") process.stdout.write(hook(readJson(0), values.agent, global));
  else if (command === "search") console.log(await search(rest.join(" "), process.cwd()));
  // Started by the hook in the background, once a day: not for people to run.
  else if (command === "update-check") await checkForUpdate();
  else throw new Error(`Unknown command: ${command}`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // Not 2: agents read that as an order to block the prompt.
  process.exitCode = 1;
}
