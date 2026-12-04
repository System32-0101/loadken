import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { profileProject, shortlist } from "@kynter/core";
import { type LocalSkill, localSkills } from "@kynter/providers";

interface Config {
  /** Ask which skills to use instead of letting the agent choose. */
  ask?: boolean;
}

const CHOOSE = `If one of them would help with this request, read its file before you start. Ignore the rest.`;

const ASK = `If any of them would help with this request, ask the user which ones to use before you start: one multiple-choice question, up to 4 options, the most useful first and marked as recommended. Then read the files of the chosen ones. Don't ask again about skills the user already chose or declined.`;

function readConfig(cwd: string): Config {
  const path = join(cwd, "kynter.json");
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`Kynter: ${path} is not valid JSON`);
  }
}

const shorten = (text: string) => (text.length > 160 ? `${text.slice(0, 159)}…` : text);

/** The text the agent receives. */
export function recommend(skills: LocalSkill[], { ask }: Config): string {
  const list = skills.map(
    ({ id, description, path }) =>
      `- ${id.replace("skill:", "")}: ${shorten(description)} (${path})`,
  );
  return [
    "Kynter: installed skills that fit this project and request.",
    ...list,
    ask ? ASK : CHOOSE,
  ].join("\n");
}

/** Answers the UserPromptSubmit hook of Claude Code and Codex. Says nothing when no skill fits. */
export function hook(input: { prompt: string; cwd: string }): string {
  const skills = shortlist(input.prompt, profileProject(input.cwd), localSkills(input.cwd));
  if (!skills.length) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "UserPromptSubmit",
      additionalContext: recommend(skills, readConfig(input.cwd)),
    },
  });
}
