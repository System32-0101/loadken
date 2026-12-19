import { parseJson } from "./json.ts";

export type Versions = Record<string, string | null>;

/** Direct dependencies of each workspace package, by folder. The root is ".". */
export type Workspaces = Map<string, Versions>;

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export const directDependencies = (manifest: Manifest) =>
  Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });

const toWorkspaces = (
  manifests: [folder: string, manifest: Manifest][],
  resolve: (folder: string, name: string) => string | null,
): Workspaces =>
  new Map(
    manifests.map(([folder, manifest]) => [
      folder || ".",
      Object.fromEntries(directDependencies(manifest).map((name) => [name, resolve(folder, name)])),
    ]),
  );

function parseNpm(text: string): Workspaces {
  const packages: Record<string, Manifest & { version?: string }> = parseJson(text).packages ?? {};
  return toWorkspaces(
    Object.entries(packages).filter(([path]) => !path.includes("node_modules/")),
    (folder, name) =>
      (packages[`${folder}/node_modules/${name}`] ?? packages[`node_modules/${name}`])?.version ??
      null,
  );
}

function parseBun(text: string): Workspaces {
  // bun.lock is JSON with trailing commas.
  const lock = parseJson(text.replace(/,(?=\s*[}\]])/g, ""));
  return toWorkspaces(Object.entries<Manifest>(lock.workspaces), (_folder, name) => {
    const resolved: string | undefined = lock.packages[name]?.[0];
    return resolved?.slice(resolved.lastIndexOf("@") + 1) ?? null;
  });
}

// Reads only the importers section, line by line: the rest can be megabytes of YAML.
function parsePnpm(text: string): Workspaces {
  const workspaces: Workspaces = new Map();
  const importers = text.split(/^importers:$/m)[1]?.split(/^\S/m)[0] ?? "";
  let versions: Versions = {};
  let name = "";

  for (const line of importers.split("\n")) {
    const [, indent = "", key = "", value = ""] =
      line.match(/^( +)'?([^':]+)'?:\s*(.*?)\s*$/) ?? [];
    if (indent.length === 2) {
      versions = {};
      workspaces.set(key, versions);
    } else if (indent.length === 6) {
      name = key;
    } else if (indent.length === 8 && key === "version") {
      // Drops peer suffixes: 11.2.0(rxjs@7.8.2). Local packages (link:) have no version.
      versions[name] = value.startsWith("link:") ? null : (value.split("(")[0] ?? null);
    }
  }
  return workspaces;
}

export const lockfiles = [
  { file: "pnpm-lock.yaml", packageManager: "pnpm", parse: parsePnpm },
  { file: "package-lock.json", packageManager: "npm", parse: parseNpm },
  { file: "bun.lock", packageManager: "bun", parse: parseBun },
] as const;
