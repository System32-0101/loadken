import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { directDependencies, lockfiles, type Versions, type Workspaces } from "./lockfiles.ts";

export interface ProjectProfile {
  packageManager: (typeof lockfiles)[number]["packageManager"] | null;
  /** Direct dependencies and their installed version, null when unknown. */
  dependencies: Versions;
  /** What dependencies alone do not tell, such as "docker" or "next-app-router". */
  signals: string[];
}

const SIGNALS: { signal: string; paths: string[]; requires?: string }[] = [
  {
    signal: "docker",
    paths: [
      "Dockerfile",
      "docker-compose.yml",
      "docker-compose.yaml",
      "compose.yml",
      "compose.yaml",
    ],
  },
  { signal: "github-actions", paths: [".github/workflows"] },
  { signal: "next-app-router", paths: ["app", "src/app"], requires: "next" },
  { signal: "next-pages-router", paths: ["pages", "src/pages"], requires: "next" },
  { signal: "nest-modules", paths: ["src/modules"], requires: "@nestjs/core" },
];

function findUp(from: string, files: readonly string[]): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    if (files.some((file) => existsSync(join(dir, file)))) return dir;
    if (dir === dirname(dir)) return null;
  }
}

function detectSignals(dir: string, dependencies: Versions): string[] {
  const signals = SIGNALS.filter(
    ({ paths, requires }) =>
      (!requires || requires in dependencies) && paths.some((path) => existsSync(join(dir, path))),
  ).map(({ signal }) => signal);

  const schema = join(dir, "prisma/schema.prisma");
  if (existsSync(schema)) {
    const provider = readFileSync(schema, "utf8").match(
      /datasource[^}]*?provider\s*=\s*"(\w+)"/,
    )?.[1];
    if (provider) signals.push(provider);
  }
  return signals;
}

/** Describes the project at `cwd`. At the root of a monorepo, all its packages together. */
export function profileProject(cwd: string): ProjectProfile {
  const packageDir = findUp(cwd, ["package.json"]);
  if (!packageDir) return { packageManager: null, dependencies: {}, signals: [] };

  const root =
    findUp(
      packageDir,
      lockfiles.map(({ file }) => file),
    ) ?? packageDir;
  const lockfile = lockfiles.find(({ file }) => existsSync(join(root, file)));
  const workspaces: Workspaces =
    lockfile?.parse(readFileSync(join(root, lockfile.file), "utf8")) ?? new Map();

  const folder = relative(root, packageDir).replaceAll("\\", "/") || ".";
  if (!workspaces.has(folder)) {
    const manifest = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
    const names = directDependencies(manifest);
    workspaces.set(folder, Object.fromEntries(names.map((name) => [name, null])));
  }

  const included =
    folder === "." ? [...workspaces] : ([[folder, workspaces.get(folder) ?? {}]] as const);
  const signals = included.flatMap(([path, versions]) => detectSignals(join(root, path), versions));
  if (folder !== ".") signals.push(...detectSignals(root, {}));
  if (workspaces.size > 1) signals.push("monorepo");

  return {
    packageManager: lockfile?.packageManager ?? null,
    dependencies: Object.assign({}, ...included.map(([, versions]) => versions)),
    signals: [...new Set(signals)].sort(),
  };
}
