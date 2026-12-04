import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { profileProject, shortlist } from "@kynter/core";
import { type LocalSkill, localSkills } from "@kynter/providers";

interface Config {
  /** Ask which suggested skills to use. When false, the agent chooses. */
  ask: boolean;
  /** Skills to use in every request, without asking. */
  always: string[];
}

interface Recommendation {
  always: LocalSkill[];
  suggested: LocalSkill[];
  ask: boolean;
}

const ALWAYS =
  "Kynter: the user always wants these skills. Read their files now, unless you already did in this conversation.";

const SUGGESTED = "Kynter: installed skills that fit this project and request.";

const CHOOSE =
  "If one of them would help with this request, read its file before you start. Ignore the rest.";

const ASK =
  "If any of them would help with this request, your first step is to ask the user which ones to use, before you explore or change anything: one multiple-choice question, up to 4 options, the most useful first and marked as recommended, each saying in plain words what it adds. Then read the files of the chosen ones and do the task. Don't ask again about skills the user already chose or declined.";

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
  return {
    ask: project.ask ?? user.ask ?? true,
    always: [...(user.always ?? []), ...(project.always ?? [])],
  };
}

const shorten = (text: string) => (text.length > 160 ? `${text.slice(0, 159)}…` : text);

const list = (skills: LocalSkill[]) =>
  skills.map(
    ({ id, description, path }) =>
      `- ${id.replace("skill:", "")}: ${shorten(description)} (${path})`,
  );

/** The text the agent receives. Empty when there is nothing to say. */
export function recommend({ always, suggested, ask }: Recommendation): string {
  return [
    ...(always.length ? [ALWAYS, ...list(always)] : []),
    ...(suggested.length ? [SUGGESTED, ...list(suggested), ask ? ASK : CHOOSE] : []),
  ].join("\n");
}

/** Answers the UserPromptSubmit hook of Claude Code and Codex. */
export function hook({ prompt, cwd }: { prompt: string; cwd: string }): string {
  const config = loadConfig(cwd);
  const skills = localSkills(cwd);
  const isAlways = ({ id }: LocalSkill) => config.always.includes(id.replace("skill:", ""));
  const additionalContext = recommend({
    always: skills.filter(isAlways),
    suggested: shortlist(
      prompt,
      profileProject(cwd),
      skills.filter((skill) => !isAlways(skill)),
    ),
    ask: config.ask,
  });

  return additionalContext
    ? JSON.stringify({
        hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext },
      })
    : "";
}
