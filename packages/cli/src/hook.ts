import { describeRequest, profileProject, projectTechnologies, shortlist } from "@loadken/core";
import { type LocalSkill, localSkills } from "@loadken/providers";
import { loadConfig } from "./config.ts";
import { shorten } from "./text.ts";

interface Recommendation {
  /** What Loadken read: the project's technologies, and what the request asks to do and where. */
  read?: { technologies: string[]; tasks: string[]; areas: string[] };
  always: LocalSkill[];
  /** Essential skills the user chose for any project, offered before the suggested ones. */
  essentials?: LocalSkill[];
  suggested: LocalSkill[];
  /** Skills the request asks for, but made for an alternative to what the project uses. */
  excluded?: LocalSkill[];
  ask: boolean;
  /** Command that finds skills to install. */
  search?: string | undefined;
}

const ALWAYS =
  "Loadken: the user always wants these skills. Read their files now, unless you already did in this conversation.";

const ESSENTIAL =
  "Loadken: essential skills the user chose for any project. When one fits this request, put it first.";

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

const and = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");

/** One line that frames the rest: the project, and what the request is about. */
export function framing({ technologies, tasks, areas }: NonNullable<Recommendation["read"]>) {
  const project = technologies.length ? `this is a ${technologies.join(", ")} project` : "";
  const about = tasks.length
    ? and(tasks) + (areas.length ? ` in the ${and(areas)}` : "")
    : and(areas);
  const request = about ? `the request is about ${about}` : "";
  const said = [project, request].filter(Boolean).join(", and ");
  return said ? `Loadken: ${said}.` : "";
}

const names = (skills: LocalSkill[]) => skills.map(({ id }) => id.replace("skill:", ""));

/**
 * The line the user sees in their agent when Loadken brings skills. Empty when it brings none.
 * Essentials are left out: they are on offer in almost every prompt, so naming them says nothing.
 */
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

const unfit = (skills: LocalSkill[]) =>
  skills.length
    ? [
        `Loadken: ${and(names(skills))} ${skills.length > 1 ? "seem" : "seems"} made for an alternative to what this project uses, so probably not for this request. Use ${skills.length > 1 ? "them" : "it"} only if the request or the code shows otherwise.`,
      ]
    : [];

/** The text the agent receives. Empty when there is nothing to say. */
export function recommend({
  read,
  always,
  essentials = [],
  suggested,
  excluded = [],
  ask,
  search,
}: Recommendation): string {
  const offers = essentials.length + suggested.length > 0;
  const asks = (offers && ask) || Boolean(search);
  const says = always.length > 0 || offers || excluded.length > 0 || Boolean(search);
  const frame = read && says ? framing(read) : "";
  return [
    ...(frame ? [frame] : []),
    ...(always.length ? [ALWAYS, ...list(always)] : []),
    ...(essentials.length ? [ESSENTIAL, ...list(essentials)] : []),
    ...(suggested.length ? [SUGGESTED, ...list(suggested)] : []),
    ...(offers ? [ask ? ASK : CHOOSE] : []),
    ...unfit(excluded),
    ...(search ? [...(offers ? [] : [NONE]), discover(search)] : []),
    ...(asks ? [LABEL] : []),
  ].join("\n");
}

/** Answers the UserPromptSubmit hook of Claude Code and Codex. */
export function hook({ prompt, cwd }: { prompt: string; cwd: string }): string {
  const config = loadConfig(cwd);
  const skills = localSkills(cwd);
  const isAlways = ({ id }: LocalSkill) => config.always.includes(id.replace("skill:", ""));
  const profile = profileProject(cwd);
  const { tasks, areas } = describeRequest(prompt);
  const isTask = tasks.length + areas.length > 0;
  const always = skills.filter(isAlways);
  const isEssential = ({ id }: LocalSkill) => config.essentials.includes(id.replace("skill:", ""));
  // A thanks or a "go on" is not a request an essential could help with.
  const isRequest = isTask || prompt.trim().split(/\s+/).length >= 3;
  const essentials = isRequest ? skills.filter(isEssential) : [];
  const { suggested, excluded } = shortlist(
    prompt,
    profile,
    skills.filter(
      (skill) =>
        !isAlways(skill) &&
        !isEssential(skill) &&
        config.sources.includes(skill.scope) &&
        // Loadken already does what it does.
        skill.id !== "skill:find-skills",
    ),
  );
  const additionalContext = recommend({
    read: { technologies: [...projectTechnologies(profile)], tasks, areas },
    always,
    essentials,
    suggested,
    excluded,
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
