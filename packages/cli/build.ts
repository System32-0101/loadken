import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

process.chdir(import.meta.dir);

const result = await Bun.build({
  entrypoints: ["src/main.ts"],
  target: "node",
  outdir: "dist",
  sourcemap: "external",
});
if (!result.success) throw new AggregateError(result.logs, "Build failed");

// The bundle includes other people's code, and their licenses must travel with it.
const { sources }: { sources: string[] } = JSON.parse(readFileSync("dist/main.js.map", "utf8"));
const packages = new Set(
  sources.flatMap(
    (source) =>
      source.replaceAll("\\", "/").match(/^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0] ?? [],
  ),
);
if (!packages.size) throw new Error("No third-party packages found in the source map");
const licenses = [...packages].sort().map((source) => {
  const folder = join("dist", source);
  const { name, version } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
  const file = readdirSync(folder).find((entry) => /^licen[sc]e/i.test(entry));
  if (!file) throw new Error(`${name} has no license file`);
  return `${name} ${version}\n\n${readFileSync(join(folder, file), "utf8").trim()}\n`;
});
writeFileSync("dist/THIRD_PARTY_LICENSES.txt", licenses.join(`\n${"-".repeat(80)}\n\n`));
rmSync("dist/main.js.map");
copyFileSync("../../LICENSE", "LICENSE");
console.log(`Built dist/main.js with ${packages.size} third-party packages`);
