import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ConfigFile, mergeConfig, type Source, saveProjectConfig } from "../src/config.ts";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "loadken-config-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

test("without files: it asks, looks in the project and the computer, and has no lists", () => {
  expect(mergeConfig({}, {})).toEqual({
    ask: true,
    sources: ["project", "computer"],
    always: [],
    everAsk: [],
    essentials: [],
    agent: null,
    skillSets: [],
  });
});

test("both lists of everAsk count, and a skill is in one list only", () => {
  const config = mergeConfig(
    { always: ["a"], everAsk: ["b", "c"], essentials: ["d"] },
    { everAsk: ["a", "d", "b"], essentials: ["c", "e"] },
  );
  expect(config).toMatchObject({ always: ["a"], everAsk: ["b", "c", "d"], essentials: ["e"] });
});

test("a skill set replaces the settings it names, and the agent inherits the others", () => {
  const user: ConfigFile = {
    always: ["caveman"],
    essentials: ["tdd"],
    skillSets: { backend: { always: ["postgres"], sources: ["computer"] } },
  };
  const project: ConfigFile = { ask: false, everAsk: ["graphify"] };
  expect(mergeConfig(user, project, "backend")).toEqual({
    ask: false,
    sources: ["computer"],
    always: ["postgres"],
    everAsk: ["graphify"],
    essentials: ["tdd"],
    agent: "backend",
    skillSets: ["backend"],
  });
  // The others keep the general settings.
  for (const agent of [undefined, "Backend", "frontend"]) {
    expect(mergeConfig(user, project, agent)).toMatchObject({ always: ["caveman"], agent: null });
  }
});

test("the same skill set in both files: its lists join, and the project's ask and sources win", () => {
  const config = mergeConfig(
    { skillSets: { backend: { ask: true, sources: ["computer"], everAsk: ["a"] }, mine: {} } },
    { ask: true, skillSets: { backend: { ask: false, everAsk: ["b", "a"] } } },
    "backend",
  );
  expect(config).toMatchObject({ ask: false, sources: ["computer"], everAsk: ["a", "b"] });
  expect(config.skillSets).toEqual(["backend", "mine"]);
});

test("a skill set moves a skill to another list, and empties one", () => {
  const general = { always: ["graphify", "caveman"], essentials: ["tdd"] };
  const set = (settings: NonNullable<ConfigFile["skillSets"]>[string]) =>
    mergeConfig(general, { skillSets: { backend: settings } }, "backend");
  // Without leaving the inherited list, always would win and it could never be moved.
  expect(set({ everAsk: ["graphify"] })).toMatchObject({
    always: ["caveman"],
    everAsk: ["graphify"],
  });
  expect(set({ essentials: ["graphify"] })).toMatchObject({
    always: ["caveman"],
    essentials: ["graphify"],
  });
  expect(set({ always: [] })).toMatchObject({ always: [], essentials: ["tdd"] });
  expect(set({ always: ["x"], everAsk: ["x"] })).toMatchObject({ always: ["x"], everAsk: [] });
  // An empty set is still one: the agent gets the general settings.
  expect(set({})).toMatchObject({ ...general, agent: "backend" });
});

test("agents of a plugin, built in, or named as something every object has", () => {
  const file: ConfigFile = {
    skillSets: { "my-plugin:backend": { ask: false }, Explore: { ask: false } },
  };
  expect(mergeConfig(file, {}, "my-plugin:backend").ask).toBe(false);
  expect(mergeConfig(file, {}, "Explore").ask).toBe(false);
  for (const agent of ["constructor", "toString", "__proto__"]) {
    expect(mergeConfig(file, { skillSets: {} }, agent).agent).toBeNull();
  }
});

test("an unknown source in a skill set is an error too, whoever runs", () => {
  const sources = ["skill.sh"] as unknown as Source[];
  const file: ConfigFile = { skillSets: { backend: { sources } } };
  for (const agent of [undefined, "backend"]) {
    expect(() => mergeConfig(file, {}, agent)).toThrow(
      'Loadken: unknown source "skill.sh". Available: project, computer, skills.sh',
    );
  }
});

test("saving the settings keeps the skill sets, which are edited by hand", async () => {
  const skillSets = { backend: { always: ["postgres"] } };
  const path = join(dir, "loadken.json");
  await Bun.write(path, JSON.stringify({ ask: true, skillSets }));
  const saved = { ask: false, always: [], everAsk: ["graphify"], essentials: [] };
  saveProjectConfig(dir, saved);
  expect(await Bun.file(path).json()).toEqual({ ...saved, skillSets });
});
