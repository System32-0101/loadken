import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { profileProject, projectTechnologies } from "../src/index.ts";

const fixtures = join(import.meta.dir, "../../../eval/fixtures");

const expected: Record<string, [packageManager: string, ...signals: string[]]> = {
  "astro-landing": ["npm"],
  "express-mongoose": ["npm"],
  "express-prisma": ["npm", "mysql"],
  "fastify-drizzle": ["pnpm", "docker"],
  "hono-bun": ["bun"],
  "nest-mongoose": ["pnpm", "docker", "nest-modules"],
  "nest-prisma": ["npm", "docker", "postgresql"],
  "next-fastapi": ["npm", "python"],
  "next-pages": ["npm", "next-pages-router"],
  "next-shop": ["pnpm", "next-app-router"],
  "node-cli": ["pnpm", "github-actions"],
  "nuxt-blog": ["pnpm"],
  "pnpm-monorepo": ["pnpm", "monorepo"],
  "react-vite": ["bun"],
  "sveltekit-app": ["pnpm"],
  "vue-vite": ["npm"],
};

test.each(Object.entries(expected))("profiles %s", async (name, [packageManager, ...signals]) => {
  const dir = join(fixtures, name);
  const profile = profileProject(dir);
  expect(profile).toMatchObject({ packageManager, signals });

  const manifest = await Bun.file(join(dir, "package.json")).json();
  const ranges: Record<string, string> = { ...manifest.dependencies, ...manifest.devDependencies };
  for (const [dependency, range] of Object.entries(ranges)) {
    expect(Bun.semver.satisfies(profile.dependencies[dependency] ?? "", range)).toBe(true);
  }
});

test("covers a whole monorepo from its root, and one package from its folder", () => {
  const root = join(fixtures, "pnpm-monorepo");
  const names = (dir: string) => Object.keys(profileProject(dir).dependencies).sort();

  expect(names(root)).toContain("next");
  expect(names(root)).toContain("@nestjs/core");
  expect(names(join(root, "apps/api"))).toEqual(["@nestjs/common", "@nestjs/core"]);
});

test("leaves versions unknown without a lockfile", async () => {
  const dir = mkdtempSync(join(tmpdir(), "loadken-profile-"));
  await Bun.write(join(dir, "package.json"), '{"dependencies":{"express":"^5"}}');

  expect(profileProject(dir)).toEqual({
    packageManager: null,
    dependencies: { express: null },
    signals: [],
  });
  rmSync(dir, { recursive: true });
});

test("reads a package.json and a lockfile saved with a byte order mark", async () => {
  // What Windows PowerShell 5.1 writes with Set-Content -Encoding utf8.
  const dir = mkdtempSync(join(tmpdir(), "loadken-profile-"));
  await Bun.write(join(dir, "package.json"), '\uFEFF{"dependencies":{"express":"^5"}}');
  await Bun.write(
    join(dir, "package-lock.json"),
    '\uFEFF{"packages":{"":{"dependencies":{"express":"^5"}},"node_modules/express":{"version":"5.1.0"}}}',
  );

  expect(profileProject(dir)).toMatchObject({
    packageManager: "npm",
    dependencies: { express: "5.1.0" },
  });
  rmSync(dir, { recursive: true });
});

test("knows the language of a project with no package.json", async () => {
  // Outside the repository, which has a package.json of its own.
  const dir = mkdtempSync(join(tmpdir(), "loadken-profile-"));
  await Bun.write(join(dir, "go.mod"), "module example.com/inventory\n");
  expect(projectTechnologies(profileProject(dir))).toEqual(new Set(["golang"]));
  rmSync(dir, { recursive: true, force: true });
});

test("does not take the stack of a package.json in a folder above the project", async () => {
  // Such as ~/projects/package.json, with the projects in folders inside it.
  const parent = mkdtempSync(join(tmpdir(), "loadken-parent-"));
  await Bun.write(join(parent, "package.json"), '{"dependencies":{"react":"^19"}}');

  // A Python project, with no package.json of its own.
  await Bun.write(join(parent, "api/pyproject.toml"), '[project]\nname = "api"\n');
  expect(projectTechnologies(profileProject(join(parent, "api")))).toEqual(new Set(["python"]));

  // An empty project, in a repository of its own.
  await Bun.write(join(parent, "empty/.git/HEAD"), "ref: refs/heads/main\n");
  expect(profileProject(join(parent, "empty"))).toEqual({
    packageManager: null,
    dependencies: {},
    signals: [],
  });

  // A folder in a JavaScript repository still belongs to it.
  await Bun.write(join(parent, "src/.keep"), "");
  expect(Object.keys(profileProject(join(parent, "src")).dependencies)).toEqual(["react"]);
  rmSync(parent, { recursive: true, force: true });
});

test("finds other languages in the repository, such as a Python API next to the web app", () => {
  expect(profileProject(join(fixtures, "next-fastapi")).signals).toContain("python");
  expect(profileProject(join(fixtures, "next-shop")).signals).not.toContain("python");
});
