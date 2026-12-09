import { spawnSync } from "node:child_process";

/** How much an essential skill is worth to most people: init checks the high ones. */
export type Priority = "high" | "medium" | "project" | "optional";

export interface Essential {
  /** The skill's name, as its SKILL.md gives it and `--skill` takes it. */
  name: string;
  /** GitHub owner/repo, as `npx skills add` takes it. */
  source: string;
  /** SPDX id, or null when the repository states none and its author keeps all rights. */
  license: string | null;
  priority: Priority;
  /** What it does, in one line. */
  description: string;
  /** What it installs or sends, for the user to know before installing it. */
  warning?: string;
}

/**
 * Skills useful in any project, whatever its stack. One skill each, never a collection. Each was
 * read in full, scripts included, and checked against the security audits on skills.sh. The website lists
 * the same ones: keep loadken-web's essentials page in step.
 */
export const ESSENTIALS: readonly Essential[] = [
  {
    name: "prompt-enhancer",
    source: "sammcj/agentic-coding",
    license: "Apache-2.0",
    priority: "high",
    description:
      "Rewrites a prompt the way an expert would ask it, without changing what you asked",
  },
  {
    name: "verification-before-completion",
    source: "obra/superpowers",
    license: "MIT",
    priority: "high",
    description: "The agent runs the checks and reads their output before it says the work is done",
  },
  {
    name: "caveman",
    source: "JuliusBrussee/caveman",
    license: "Apache-2.0",
    priority: "medium",
    description: "The agent answers in short, plain sentences and keeps every technical detail",
  },
  {
    name: "graphify",
    source: "Graphify-Labs/graphify",
    license: "Apache-2.0",
    priority: "project",
    description: "Turns your code and docs into a knowledge graph the agent can query",
    warning:
      "Installs the Python package graphifyy, and sends your documents and images to Gemini when GEMINI_API_KEY or GOOGLE_API_KEY is set",
  },
  {
    name: "muscle-memory",
    source: "alektrich/skills",
    license: null,
    priority: "optional",
    description:
      "The agent becomes a mentor: you write the code, it reviews it and gives hints instead of the solution",
    warning: "States no license, so its author keeps all rights",
  },
];

export type Scope = "project" | "computer";

/** The essentials with these names that are not installed yet, in catalog order. */
export const missing = (names: string[], installed: string[]) =>
  ESSENTIALS.filter(({ name }) => names.includes(name) && !installed.includes(name));

/** How a package runner starts a command it downloads. */
export type Runner = "npx --yes" | "pnpm dlx" | "bunx";

/** The runner that started Loadken, read from what npx, pnpm dlx and bunx set. npx otherwise. */
export function detectRunner(userAgent = process.env.npm_config_user_agent ?? ""): Runner {
  if (userAgent.startsWith("pnpm/")) return "pnpm dlx";
  if (userAgent.startsWith("bun/")) return "bunx";
  return "npx --yes";
}

/** Installs an essential with the skills CLI, through the user's runner. False when it fails. */
export function install(essential: Essential, scope: Scope, cwd: string): boolean {
  const command = installCommand(essential, scope, detectRunner());
  const run = spawnSync(command, { cwd, shell: true, stdio: "ignore" });
  return run.status === 0;
}

/** The command that installs a skill from skills.sh, for this project or for the whole computer. */
export const installCommand = (
  { source, name }: Pick<Essential, "source" | "name">,
  scope: Scope = "project",
  runner: Runner = "npx --yes",
) =>
  `${runner} skills add ${source} --skill ${name} --yes${scope === "computer" ? " --global" : ""}`;
