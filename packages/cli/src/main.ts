#!/usr/bin/env node
import { parseArgs } from "node:util";
import pkg from "../package.json" with { type: "json" };

const HELP = `Usage: kynter [options]

Options:
  -v, --version  Print the version
  -h, --help     Show this help`;

function main(): number {
  let values: { version?: boolean; help?: boolean };
  try {
    ({ values } = parseArgs({
      options: {
        version: { type: "boolean", short: "v" },
        help: { type: "boolean", short: "h" },
      },
    }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }

  console.log(values.version ? pkg.version : HELP);
  return 0;
}

process.exitCode = main();
