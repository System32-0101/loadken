import { classifyIntents, profileProject, shortlist } from "@loadken/core";
import { type LocalSkill, localSkills } from "@loadken/providers";
import { loadConfig } from "./config.ts";
import { shorten } from "./text.ts";

interface Recommendation {
  always: LocalSkill[];
  suggested: LocalSkill[];
  ask: boolean;
  /** Command that finds skills to install. */
  search?: string | undefined;
}

const ALWAYS =
  "Loadken: the user always wants these skills. Read their files now, unless you already did in this conversation.";

const SUGGESTED = "Loadken: installed skills that fit this project and request.";

const NONE = "Loadken: no installed skill fits this request.";

const CHOOSE =
  "If one of them would help with this request, read its file before you start. Ignore the rest.";

const SITE = "loadken.dmrstudio.dev";

const ASK =
  "If any of them would help with this request, your first step is to ask the user which ones to use, before you explore or change anything: one multiple-choice question, up to 4 options, the most useful first and marked as recommended, each saying in plain words what it adds. Then read the files of the chosen ones and do the task. Don't ask again about skills the user already chose or declined.";

const discover = (search: string) =>
  `If this request is more than a small change and no installed skill covers its main topic, look for one before anything else: ${search} "<2 to 4 English words about the topic>". Offer the user what fits in one multiple-choice question, together with any useful skill above, saying where each one comes from. Don't search twice for the same topic, and use this instead of the find-skills skill: it also checks security audits.`;

/** How the agent labels its question, so the user knows Loadken asked it. */
const LABEL = `Give any question about skills the header "Loadken" and end it with "(suggested by Loadken · ${SITE})".`;

const names = (skills: LocalSkill[]) => skills.map(({ id }) => id.replace("skill:", ""));

/** The line the user sees in their agent when Loadken brings skills. Empty when it brings none. */
export function notice({
  always,
  suggested,
}: Pick<Recommendation, "always" | "suggested">): string {
  const skills = [...names(always), ...names(suggested)];
  return skills.length ? `Loadken · ${skills.join(", ")} · ${SITE}` : "";
}

const list = (skills: LocalSkill[]) =>
  skills.map(
    ({ id, description, path }) =>
      `- ${id.replace("skill:", "")}: ${shorten(description)} (${path})`,
  );

/** The text the agent receives. Empty when there is nothing to say. */
export function recommend({ always, suggested, ask, search }: Recommendation): string {
  const asks = (suggested.length > 0 && ask) || Boolean(search);
  return [
    ...(always.length ? [ALWAYS, ...list(always)] : []),
    ...(suggested.length ? [SUGGESTED, ...list(suggested), ask ? ASK : CHOOSE] : []),
    ...(search ? [...(suggested.length ? [] : [NONE]), discover(search)] : []),
    ...(asks ? [LABEL] : []),
  ].join("\n");
}

/** Answers the UserPromptSubmit hook of Claude Code and Codex. */
export function hook({ prompt, cwd }: { prompt: string; cwd: string }): string {
  const config = loadConfig(cwd);
  const skills = localSkills(cwd);
  const isAlways = ({ id }: LocalSkill) => config.always.includes(id.replace("skill:", ""));
  const isTask = Object.keys(classifyIntents(prompt)).length > 0;
  const always = skills.filter(isAlways);
  const suggested = shortlist(
    prompt,
    profileProject(cwd),
    skills.filter(
      (skill) =>
        !isAlways(skill) &&
        config.sources.includes(skill.scope) &&
        // Loadken already does what it does.
        skill.id !== "skill:find-skills",
    ),
  );
  const additionalContext = recommend({
    always,
    suggested,
    ask: config.ask,
    search:
      config.sources.includes("skills.sh") && isTask
        ? `node "${process.argv[1]?.replaceAll("\\", "/")}" search`
        : undefined,
  });
  const systemMessage = notice({ always, suggested });

  return additionalContext
    ? JSON.stringify({
        ...(systemMessage && { systemMessage }),
        hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext },
      })
    : "";
}
