#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import pkg from "../package.json" with { type: "json" };
import { hook } from "./hook.ts";

const HELP = `Usage: kynter [command] [options]

Commands:
  hook           Recommend skills for a prompt. Agents run it: it reads JSON from stdin

Options:
  -v, --version  Print the version
  -h, --help     Show this help`;

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command] = positionals;

  if (values.version) console.log(pkg.version);
  else if (values.help || !command) console.log(HELP);
  else if (command === "hook") process.stdout.write(hook(JSON.parse(readFileSync(0, "utf8"))));
  else throw new Error(`Unknown command: ${command}`);
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // Not 2: agents read that as an order to block the prompt.
  process.exitCode = 1;
}
