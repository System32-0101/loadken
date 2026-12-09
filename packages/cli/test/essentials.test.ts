import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../src/config.ts";
import { ESSENTIALS, installCommand } from "../src/essentials.ts";

test("each essential is one skill from a GitHub repository, listed once", () => {
  const names = ESSENTIALS.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  for (const { name, source, license } of ESSENTIALS) {
    expect(name).toMatch(/^[a-z0-9-]+$/);
    expect(source).toMatch(/^[\w.-]+\/[\w.-]+$/);
    expect(license).not.toBe("");
  }
});

test("installs one skill, for the project or for the whole computer", () => {
  const skill = { source: "obra/superpowers", name: "verification-before-completion" };
  expect(installCommand(skill)).toBe(
    "npx --yes skills add obra/superpowers --skill verification-before-completion --yes",
  );
  expect(installCommand(skill, "computer")).toEndWith(" --yes --global");
});

let dir: string;
const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "loadken-essentials-"));
  process.env.HOME = process.env.USERPROFILE = join(dir, "home");
});

afterAll(async () => {
  Object.assign(process.env, saved);
  await rm(dir, { recursive: true, force: true });
});

test("the user's essentials and the project's both count, and always wins", async () => {
  const project = join(dir, "project");
  await Bun.write(join(dir, "home/.loadken.json"), '{ "essentials": ["caveman", "graphify"] }');
  await Bun.write(
    join(project, "loadken.json"),
    '{ "essentials": ["graphify", "prompt-enhancer"], "always": ["caveman"] }',
  );

  expect(loadConfig(project)).toMatchObject({
    always: ["caveman"],
    essentials: ["graphify", "prompt-enhancer"],
  });
  expect(loadConfig(dir).essentials).toEqual(["caveman", "graphify"]);
});
