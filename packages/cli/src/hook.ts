import { readFileSync } from "node:fs";
import { describeRequest, profileProject, projectTechnologies, shortlist } from "@loadken/core";
import { type LocalSkill, localSkills } from "@loadken/providers";
import { loadConfig } from "./config.ts";
import { shorten } from "./text.ts";
import { newerVersion, updateNotice } from "./update.ts";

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
  "Loadken: the user wants these skills in every request. They are already chosen, so don't ask about them: follow their instructions in this answer. Loadken added them at the start of the session; if they are not in your context, read their files now, before anything else.";

const ESSENTIAL =
  "Loadken: essential skills the user chose for any project, described at the start of the session. When one fits this request, put it first.";

const SESSION_ESSENTIALS =
  "Loadken: essential skills the user chose for any project. Loadken names them again in the requests they may help with.";

const SUGGESTED = "Loadken: installed skills that fit this project and request.";

const NONE = "Loadken: no installed skill fits this request.";

const CHOOSE =
  "If one of the essential or suggested skills would help with this request, read its file before you start. Ignore the others.";

const SITE = "loadken.dmrstudio.dev";

const ASK =
  "If any of the essential or suggested skills would help with this request, your first step is to ask the user which ones to use, before you explore or change anything: one multiple-choice question, up to 4 options, the most useful first and marked as recommended, each saying in plain words what it adds. Then read the files of the chosen ones and do the task. Don't ask again about skills the user already chose or declined.";

const SESSION =
  "Loadken: the user wants these skills in every request of this session. They are already chosen, so don't ask about them: follow their instructions from the first prompt on.";

const TOO_LONG =
  "Loadken: these skills are also always on, but too long to include here. Read their files now, before you answer:";

/** Claude Code cuts a hook's text at 10,000 characters and keeps the rest in a file nobody reads. */
const SESSION_BUDGET = 9500;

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

/** Skills the session start already described: their names and files are enough. */
const brief = (skills: LocalSkill[]) =>
  skills.map(({ id, path }) => `- ${id.replace("skill:", "")} (${path})`);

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
    ...(always.length ? [ALWAYS, ...brief(always)] : []),
    ...(essentials.length ? [ESSENTIAL, ...brief(essentials)] : []),
    ...(suggested.length ? [SUGGESTED, ...list(suggested)] : []),
    ...(offers ? [ask ? ASK : CHOOSE] : []),
    ...unfit(excluded),
    ...(search ? [...(offers ? [] : [NONE]), discover(search)] : []),
    ...(asks ? [LABEL] : []),
  ].join("\n");
}

/** A SKILL.md without its frontmatter. */
const body = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
    .trim();

/**
 * The text that opens each session: the instructions of the skills the user always wants, so the
 * agent has them without having to read anything. The ones that do not fit are listed by path.
 */
export function session(
  always: { name: string; path: string; text: string }[],
  /** Characters the rest of the session's text takes. */
  reserved = 0,
): string {
  if (!always.length) return "";
  const included: string[] = [];
  const left: string[] = [];
  let used = reserved + SESSION.length + TOO_LONG.length;
  for (const { name, path, text } of always) {
    const block = `<skill name="${name}" path="${path}">\n${text}\n</skill>`;
    if (used + block.length + 1 <= SESSION_BUDGET) {
      included.push(block);
      used += block.length + 1;
    } else left.push(`- ${name} (${path})`);
  }
  return [SESSION, ...included, ...(left.length ? [TOO_LONG, ...left] : [])].join("\n");
}

/**
 * Answers the SessionStart hook: the always-on skills, the essentials described once so that
 * prompts only name them, and the names that match no skill.
 */
function sessionStart(cwd: string): string {
  const config = loadConfig(cwd);
  const { always } = config;
  const installed = localSkills(cwd);
  const skills = installed.filter(({ id }) => always.includes(id.replace("skill:", "")));
  const essentials = installed.filter(({ id }) =>
    config.essentials.includes(id.replace("skill:", "")),
  );
  const found = names(skills);
  const absent = always.filter((name) => !found.includes(name));
  const latest = newerVersion();
  const update = latest ? updateNotice(latest) : null;
  const before = [
    ...(update ? [update.context] : []),
    ...(essentials.length ? [SESSION_ESSENTIALS, ...list(essentials)] : []),
  ].join("\n");
  const additionalContext = [
    before,
    session(
      // In the user's order, which is the order they fit in.
      always.flatMap((name) => {
        const skill = skills.find(({ id }) => id === `skill:${name}`);
        return skill ? [{ name, path: skill.path, text: body(skill.path) }] : [];
      }),
      before.length + 1,
    ),
  ]
    .filter(Boolean)
    .join("\n");
  const systemMessage = [
    ...(update ? [update.systemMessage] : []),
    ...(found.length ? [`Loadken · always: ${found.join(", ")} · ${SITE}`] : []),
    ...(absent.length
      ? [
          `Loadken: ${and(absent)} ${absent.length > 1 ? "are" : "is"} set to always, but no installed skill has that name. Check loadken.json and ~/.loadken.json.`,
        ]
      : []),
  ].join("\n");
  return additionalContext || systemMessage
    ? JSON.stringify({
        ...(systemMessage && { systemMessage }),
        ...(additionalContext && {
          hookSpecificOutput: { hookEventName: "SessionStart", additionalContext },
        }),
      })
    : "";
}

interface HookInput {
  hook_event_name?: string;
  prompt?: string;
  /** How the session started: startup, resume, clear, compact or fork. */
  source?: string;
  cwd: string;
}

/**
 * Starts whose transcript the agent replays, with what the hook said when the session began.
 * Hooks connected by 0.1.0-alpha.7 have no matcher, so they still run then.
 */
const REPLAYED = ["resume", "fork"];

/** Answers the SessionStart and UserPromptSubmit hooks of Claude Code and Codex. */
export function hook({ hook_event_name, prompt = "", source = "", cwd }: HookInput): string {
  if (hook_event_name !== "SessionStart") return promptSubmit(prompt, cwd);
  return REPLAYED.includes(source) ? "" : sessionStart(cwd);
}

function promptSubmit(prompt: string, cwd: string): string {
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
