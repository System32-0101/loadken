import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { readJson } from "@loadken/core";
import pkg from "../package.json" with { type: "json" };
import { fact, mark } from "./ui.ts";

/** What Loadken last learned from npm. */
interface Check {
  latest?: string;
  /** When it last asked npm. */
  checkedAt?: number;
  /** When an agent last showed the user the whole announcement. */
  announcedAt?: number;
}

const DAY = 24 * 60 * 60 * 1000;
const REGISTRY = "https://registry.npmjs.org/-/package/loadken/dist-tags";
const CHANGELOG = "https://dmrstudio.gitbook.io/loadken/docs/changelog";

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

/** Adds to what is kept. Reads it again first: the hook and the background check both write it. */
function remember(learned: Partial<Check>) {
  mkdirSync(dirname(cacheFile()), { recursive: true });
  writeFileSync(cacheFile(), `${JSON.stringify({ ...readCheck(), ...learned })}\n`);
}

/**
 * Whether something done once a day is still to do today, and if so counts it as done. When it
 * can't be counted it is not done, or it would be done again with every prompt.
 */
export function claimDaily(what: "checkedAt" | "announcedAt"): boolean {
  if (Date.now() - (readCheck()?.[what] ?? 0) < DAY) return false;
  try {
    remember({ [what]: Date.now() });
    return true;
  } catch {
    return false;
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
 * The newer version to tell the user about, or null. Once a day it starts a new check in the
 * background, so the agent never waits for npm.
 */
export function newerVersion(): string | null {
  if (isOff()) return null;
  const script = process.argv[1];
  if (script && claimDaily("checkedAt")) {
    spawn(process.execPath, [script, "update-check"], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();
  }
  const latest = readCheck()?.latest;
  return latest && isNewer(latest, pkg.version) ? latest : null;
}

/** Asks npm for the newest version and keeps it. Only the version number is asked for. */
export async function checkForUpdate() {
  try {
    const response = await fetch(REGISTRY, { signal: AbortSignal.timeout(5000) });
    const tags = (await response.json()) as Record<string, string>;
    const latest = tags[tag(pkg.version)];
    if (latest) remember({ latest });
  } catch {
    // Offline or npm is down: it tries again tomorrow.
  }
}

const updateCommand = (latest: string) => `npx loadken@${tag(latest)}`;

/** One quiet line, for the sessions between announcements. */
export const updateNotice = (latest: string) =>
  `Loadken ${latest} is out (you have ${pkg.version}). Update: ${updateCommand(latest)}`;

/** The announcement, line by line, to show in a box. */
export const updateLines = (latest: string) => [
  `${mark(`Loadken ${latest} is out`)} · you have ${pkg.version}`,
  "You are probably missing new features and fixes.",
  "",
  fact("Update", `${updateCommand(latest)} (in any of your projects)`),
  fact("Changelog", CHANGELOG),
];

/** The announcement in Markdown, for the places that render it. */
export const updateQuote = (latest: string) =>
  [
    `> **Loadken ${latest} is out** · you have ${pkg.version}`,
    ">",
    `> You are probably missing new features and fixes: [see what's new](${CHANGELOG}).`,
    ">",
    `> Update it: run \`${updateCommand(latest)}\` in any of your projects. Your agents use it from their next session.`,
  ].join("\n");

/** Asks the agent to show the announcement: not every app shows what a hook tells the user. */
export const updateRequest = (latest: string) =>
  `Loadken: a new version of Loadken is out. Start your next answer with this box, as it is, then go on. Show it only once:\n${updateQuote(latest)}`;
