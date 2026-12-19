import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { readJson } from "./json.ts";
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

/** Files that show another language in the project, such as a Python API next to the web app. */
const LANGUAGES: { signal: string; files: RegExp }[] = [
  { signal: "python", files: /^(pyproject.toml|requirements.txt|setup.py|Pipfile)$/ },
  { signal: "golang", files: /^go.mod$/ },
  { signal: "rust", files: /^Cargo.toml$/ },
  { signal: "java", files: /^(pom.xml|build.gradle(.kts)?)$/ },
  { signal: "ruby", files: /^Gemfile$/ },
  { signal: "php", files: /^composer.json$/ },
  { signal: "dotnet", files: /.(csproj|sln)$/ },
];

const SKIPPED = new Set(["node_modules", "dist", "build", "vendor"]);

/** Languages with files in a folder or in the folders right inside it. */
function detectLanguages(dir: string): string[] {
  const entries = (folder: string) => {
    try {
      return readdirSync(folder, { withFileTypes: true });
    } catch {
      return [];
    }
  };
  const top = entries(dir);
  const inside = top
    .filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith(".") && !SKIPPED.has(entry.name),
    )
    .flatMap((entry) => entries(join(dir, entry.name)));
  const names = [...top, ...inside].filter((entry) => entry.isFile()).map(({ name }) => name);
  return LANGUAGES.filter(({ files }) => names.some((name) => files.test(name))).map(
    ({ signal }) => signal,
  );
}

const samePath = (a: string, b: string) =>
  process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

/** The full path: Windows may give the short one, such as C:\Users\SYSTEM~1 for the temp folder. */
const fullPath = (path: string) => {
  try {
    return realpathSync.native(path);
  } catch {
    return resolve(path);
  }
};

/**
 * The closest folder, from `from` up, with one of `files`. It stops at the root of the repository,
 * the folder with .git, and below the user's home folder: a package.json there or above belongs to
 * no project, and an empty or Python project must not take the stack of one.
 */
function findUp(from: string, files: readonly string[]): string | null {
  const start = fullPath(from);
  const home = fullPath(homedir());
  for (let dir = start; ; dir = dirname(dir)) {
    if (samePath(dir, home) && !samePath(dir, start)) return null;
    if (files.some((file) => existsSync(join(dir, file)))) return dir;
    if (existsSync(join(dir, ".git")) || dir === dirname(dir)) return null;
  }
}

/** Whether the folder itself has the manifest of a language other than JavaScript. */
const hasOtherManifest = (dir: string) => {
  try {
    const files = readdirSync(dir);
    return LANGUAGES.some(({ files: pattern }) => files.some((name) => pattern.test(name)));
  } catch {
    return false;
  }
};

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
  // A Python or Go project inside a folder with a package.json is not that folder's Node project.
  const packageDir =
    !existsSync(join(cwd, "package.json")) && hasOtherManifest(cwd)
      ? null
      : findUp(cwd, ["package.json"]);
  // A project with no Node, such as a Django or Go one, still has a language.
  if (!packageDir) return { packageManager: null, dependencies: {}, signals: detectLanguages(cwd) };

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
    const manifest = readJson(join(packageDir, "package.json"));
    const names = directDependencies(manifest);
    workspaces.set(folder, Object.fromEntries(names.map((name) => [name, null])));
  }

  const included =
    folder === "." ? [...workspaces] : ([[folder, workspaces.get(folder) ?? {}]] as const);
  const signals = included.flatMap(([path, versions]) => detectSignals(join(root, path), versions));
  if (folder !== ".") signals.push(...detectSignals(root, {}));
  signals.push(...detectLanguages(root));
  if (workspaces.size > 1) signals.push("monorepo");

  return {
    packageManager: lockfile?.packageManager ?? null,
    dependencies: Object.assign({}, ...included.map(([, versions]) => versions)),
    signals: [...new Set(signals)].sort(),
  };
}
