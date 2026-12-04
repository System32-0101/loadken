import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pkg from "../package.json" with { type: "json" };

// Runs the built file with Node, because users run it through npx without Bun.
let outdir: string;

beforeAll(async () => {
  outdir = await mkdtemp(join(tmpdir(), "kynter-cli-"));
  await Bun.write(join(outdir, "package.json"), '{"type":"module"}');
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "../src/main.ts")],
    target: "node",
    outdir,
  });
  expect(build.success).toBe(true);
});

afterAll(() => rm(outdir, { recursive: true, force: true }));

function kynter(...args: string[]) {
  const run = Bun.spawnSync(["node", join(outdir, "main.js"), ...args]);
  return { code: run.exitCode, stdout: run.stdout.toString().trim() };
}

test("prints its version under Node", () => {
  expect(kynter("--version")).toEqual({ code: 0, stdout: pkg.version });
});

test("rejects unknown options", () => {
  expect(kynter("--nope").code).toBe(1);
});
