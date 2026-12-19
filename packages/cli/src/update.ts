import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { readJson } from "@loadken/core";
import pkg from "../package.json" with { type: "json" };

/** What Loadken last learned from npm, and when. */
interface Check {
  checkedAt: number;
  latest?: string;
}

const DAY = 24 * 60 * 60 * 1000;
const REGISTRY = "https://registry.npmjs.org/-/package/loadken/dist-tags";

const cacheFile = () => join(homedir(), ".loadken", "update.json");

/** Alphas follow the alpha tag, and releases the latest one. */
const tag = (version: string) => (version.includes("-alpha") ? "alpha" : "latest");

/** Setting LOADKEN_NO_UPDATE_CHECK turns the check and the notice off. */
const isOff = () => Boolean(process.env.LOADKEN_NO_UPDATE_CHECK);

function readCheck(): Check | null {
  if (!existsSync(cacheFile())) return null;
  try {
    return readJson(cacheFile());
  } catch {
    return null;
  }
}

/** Whether version `a` comes after `b`, prereleases such as 0.1.0-alpha.7 included. */
export function isNewer(a: string, b: string): boolean {
  const parse = (version: string) => {
    const [main = "", pre] = version.split("-", 2);
    return { main: main.split(".").map(Number), pre: pre?.split(".") ?? [] };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (x.main[i] ?? 0) - (y.main[i] ?? 0);
    if (diff) return diff > 0;
  }
  // A release comes after its prereleases.
  if (!x.pre.length || !y.pre.length) return !x.pre.length && y.pre.length > 0;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const [p, q] = [x.pre[i], y.pre[i]];
    if (p === q) continue;
    if (p === undefined) return false;
    if (q === undefined) return true;
    const [m, n] = [Number(p), Number(q)];
    if (!Number.isNaN(m) && !Number.isNaN(n)) return m > n;
    return p > q;
  }
  return false;
}

/**
 * The newer version to tell the user about, or null. When the last check is more than a day old,
 * starts a new one in the background, so the agent never waits for npm.
 */
export function newerVersion(): string | null {
  if (isOff()) return null;
  const check = readCheck();
  if (!check || Date.now() - check.checkedAt > DAY) {
    const script = process.argv[1];
    if (script) {
      spawn(process.execPath, [script, "update-check"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }).unref();
    }
  }
  return check?.latest && isNewer(check.latest, pkg.version) ? check.latest : null;
}

/** Asks npm for the newest version and keeps it. Only the version number is asked for. */
export async function checkForUpdate() {
  const previous = readCheck();
  let latest = previous?.latest;
  try {
    const response = await fetch(REGISTRY, { signal: AbortSignal.timeout(5000) });
    const tags = (await response.json()) as Record<string, string>;
    latest = tags[tag(pkg.version)] ?? latest;
  } catch {
    // Offline or npm is down: try again tomorrow.
  }
  mkdirSync(dirname(cacheFile()), { recursive: true });
  writeFileSync(cacheFile(), `${JSON.stringify({ checkedAt: Date.now(), latest })}\n`);
}

/** The line the user sees, and the box the agent is asked to show. */
export function updateNotice(latest: string) {
  const command = `npx loadken@${tag(latest)}`;
  return {
    systemMessage: `Loadken ${latest} is out (you have ${pkg.version}). Update: ${command}`,
    context: [
      `Loadken: a new version of Loadken is out. In your first answer of this session, before anything else, show the user this box as it is, then go on:`,
      `> **Loadken ${latest} is out** · you have ${pkg.version}`,
      `> Update it: run \`${command}\` in one of your projects. Your agents use it from their next session.`,
    ].join("\n"),
  };
}
