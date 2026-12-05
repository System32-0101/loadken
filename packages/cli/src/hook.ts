import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { classifyIntents, profileProject, shortlist } from "@kynter/core";
import { type LocalSkill, localSkills } from "@kynter/providers";
import { shorten } from "./text.ts";

const SOURCES = ["project", "computer", "skills.sh"] as const;

interface Config {
  /** Ask which suggested skills to use. When false, the agent chooses. */
  ask: boolean;
  /** Where suggestions come from. */
  sources: readonly (typeof SOURCES)[number][];
  /** Skills to use in every request, without asking. */
  always: string[];
}

interface Recommendation {
  always: LocalSkill[];
  suggested: LocalSkill[];
  ask: boolean;
  /** Command that finds skills to install. */
  search?: string | undefined;
}

const ALWAYS =
  "Kynter: the user always wants these skills. Read their files now, unless you already did in this conversation.";

const SUGGESTED = "Kynter: installed skills that fit this project and request.";

const NONE = "Kynter: no installed skill fits this request.";

const CHOOSE =
  "If one of them would help with this request, read its file before you start. Ignore the rest.";

const ASK =
  "If any of them would help with this request, your first step is to ask the user which ones to use, before you explore or change anything: one multiple-choice question, up to 4 options, the most useful first and marked as recommended, each saying in plain words what it adds. Then read the files of the chosen ones and do the task. Don't ask again about skills the user already chose or declined.";

const discover = (search: string) =>
  `If this request is more than a small change and no installed skill covers its main topic, look for one before anything else: ${search} "<2 to 4 English words about the topic>". Offer the user what fits in one multiple-choice question, together with any useful skill above, saying where each one comes from. Don't search twice for the same topic, and use this instead of the find-skills skill: it also checks security audits.`;

function readConfig(path: string): Partial<Config> {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Kynter: ${path} is not valid JSON`);
  }
}

/** The project's settings win over the user's, and both lists of skills count. */
function loadConfig(cwd: string): Config {
  const user = readConfig(join(homedir(), ".kynter.json"));
  const project = readConfig(join(cwd, "kynter.json"));
  const sources = project.sources ?? user.sources ?? SOURCES;
  const unknown = sources.find((source) => !SOURCES.includes(source));
  if (unknown) {
    throw new Error(`Kynter: unknown source "${unknown}". Available: ${SOURCES.join(", ")}`);
  }
  return {
    ask: project.ask ?? user.ask ?? true,
    sources,
    always: [...(user.always ?? []), ...(project.always ?? [])],
  };
}

const list = (skills: LocalSkill[]) =>
  skills.map(
    ({ id, description, path }) =>
      `- ${id.replace("skill:", "")}: ${shorten(description)} (${path})`,
  );

/** The text the agent receives. Empty when there is nothing to say. */
export function recommend({ always, suggested, ask, search }: Recommendation): string {
  return [
    ...(always.length ? [ALWAYS, ...list(always)] : []),
    ...(suggested.length ? [SUGGESTED, ...list(suggested), ask ? ASK : CHOOSE] : []),
    ...(search ? [...(suggested.length ? [] : [NONE]), discover(search)] : []),
  ].join("\n");
}

/** Answers the UserPromptSubmit hook of Claude Code and Codex. */
export function hook({ prompt, cwd }: { prompt: string; cwd: string }): string {
  const config = loadConfig(cwd);
  // Kynter already does what find-skills does.
  const skills = localSkills(cwd).filter(({ id }) => id !== "skill:find-skills");
  const isAlways = ({ id }: LocalSkill) => config.always.includes(id.replace("skill:", ""));
  const isTask = Object.keys(classifyIntents(prompt)).length > 0;
  const additionalContext = recommend({
    always: skills.filter(isAlways),
    suggested: shortlist(
      prompt,
      profileProject(cwd),
      skills.filter((skill) => !isAlways(skill) && config.sources.includes(skill.scope)),
    ),
    ask: config.ask,
    search:
      config.sources.includes("skills.sh") && isTask
        ? `node "${process.argv[1]?.replaceAll("\\", "/")}" search`
        : undefined,
  });

  return additionalContext
    ? JSON.stringify({
        hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext },
      })
    : "";
}
