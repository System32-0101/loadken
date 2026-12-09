import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Config } from "../src/config.ts";
import { detectRunner, ESSENTIALS, installCommand, missing } from "../src/essentials.ts";

test("each essential is one skill from a GitHub repository, listed once", () => {
  const names = ESSENTIALS.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  for (const { name, source, license, warning } of ESSENTIALS) {
    expect(name).toMatch(/^[a-z0-9-]+$/);
    expect(source).toMatch(/^[\w.-]+\/[\w.-]+$/);
    expect(license).not.toBe("");
    // With no license, the user hears it before choosing.
    if (license === null) expect(warning).toBeString();
  }
});

test("only the high-priority essentials come checked", () => {
  const high = ESSENTIALS.filter(({ priority }) => priority === "high").map(({ name }) => name);
  expect(high).toEqual(["prompt-enhancer", "verification-before-completion"]);
  expect(ESSENTIALS.map(({ name }) => name)).toContain("muscle-memory");
});

test("installs one skill, for the project or for the whole computer", () => {
  const skill = { source: "obra/superpowers", name: "verification-before-completion" };
  expect(installCommand(skill)).toBe(
    "npx --yes skills add obra/superpowers --skill verification-before-completion --yes",
  );
  expect(installCommand(skill, "computer")).toEndWith(" --yes --global");
});

test("installs with the runner that started Loadken, npx when it is unknown", () => {
  expect(detectRunner("pnpm/10.33.0 npm/? node/v22.12.0 win32 x64")).toBe("pnpm dlx");
  expect(detectRunner("bun/1.3.3 npm/? node/v24.3.0 win32 x64")).toBe("bunx");
  expect(detectRunner("npm/10.9.0 node/v22.12.0 win32 x64 workspaces/false")).toBe("npx --yes");
  expect(detectRunner("")).toBe("npx --yes");
  const skill = { source: "JuliusBrussee/caveman", name: "caveman" };
  expect(installCommand(skill, "computer", "pnpm dlx")).toBe(
    "pnpm dlx skills add JuliusBrussee/caveman --skill caveman --yes --global",
  );
});

test("installs only the chosen essentials this computer lacks", () => {
  const lacking = missing(["graphify", "caveman", "unknown"], ["caveman"]);
  expect(lacking.map(({ name }) => name)).toEqual(["graphify"]);
});

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "loadken-essentials-"));
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

const config = pathToFileURL(join(import.meta.dir, "../src/config.ts")).href;

/**
 * Loads the settings in a process of its own, with a home folder of its own: on Linux,
 * os.homedir() ignores changes to HOME made in the running process.
 */
function loadConfigAt(cwd: string, home: string): Config {
  const script = `import { loadConfig } from ${JSON.stringify(config)};
console.log(JSON.stringify(loadConfig(${JSON.stringify(cwd)})));`;
  const run = Bun.spawnSync([process.execPath, "-e", script], {
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return JSON.parse(run.stdout.toString());
}

test("the user's essentials and the project's both count, and always wins", async () => {
  const home = join(dir, "home");
  const project = join(dir, "project");
  await Bun.write(join(home, ".loadken.json"), '{ "essentials": ["caveman", "graphify"] }');
  await Bun.write(
    join(project, "loadken.json"),
    '{ "essentials": ["graphify", "prompt-enhancer"], "always": ["caveman"] }',
  );

  expect(loadConfigAt(project, home)).toMatchObject({
    always: ["caveman"],
    essentials: ["graphify", "prompt-enhancer"],
  });
  expect(loadConfigAt(dir, home).essentials).toEqual(["caveman", "graphify"]);
});
