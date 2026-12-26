import { readFileSync } from "node:fs";
import {
  describeRequest,
  fitsProject,
  knowsOnlyLanguage,
  type ProjectProfile,
  profileProject,
  projectTechnologies,
  shortlist,
} from "@loadken/core";
import { type LocalSkill, localSkills } from "@loadken/providers";
import { type Adapter, type Answer, adapterFor, type HookEvent } from "./adapters.ts";
import { AGENTS, hasOwnHooks } from "./agents.ts";
import { loadConfig } from "./config.ts";
import { shorten } from "./text.ts";
import { claimDaily, newerVersion, updateNotice, updateRequest } from "./update.ts";

interface Recommendation {
  /** What Loadken read: the project's technologies, and what the request asks to do and where. */
  read?: { technologies: string[]; tasks: string[]; areas: string[] };
  always: LocalSkill[];
  /** Essential skills the user chose for any project, offered before the suggested ones. */
  essentials?: LocalSkill[];
  suggested: LocalSkill[];
  /** The session start listed the skills that fit the project, for the agent to choose among. */
  catalog?: boolean;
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

const CATALOG =
  "Loadken: knows only this project's language, not its frameworks, so it ranks no skills for this request. The suggested skills are the installed ones that fit the project, listed at the start of the session.";

const SESSION_CATALOG =
  "Loadken: installed skills that fit this project's technologies. Loadken knows only its language, so in each request the agent chooses among them, by what the request asks.";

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
  catalog = false,
  excluded = [],
  ask,
  search,
}: Recommendation): string {
  const offers = essentials.length + suggested.length > 0 || catalog;
  const asks = (offers && ask) || Boolean(search);
  const says = always.length > 0 || offers || excluded.length > 0 || Boolean(search);
  const frame = read && says ? framing(read) : "";
  return [
    ...(frame ? [frame] : []),
    ...(always.length ? [ALWAYS, ...brief(always)] : []),
    ...(essentials.length ? [ESSENTIAL, ...brief(essentials)] : []),
    ...(catalog ? [CATALOG] : suggested.length ? [SUGGESTED, ...list(suggested)] : []),
    ...(offers ? [ask ? ASK : CHOOSE] : []),
    ...unfit(excluded),
    ...(search ? [...(offers ? [] : [NONE]), discover(search)] : []),
    ...(asks ? [LABEL] : []),
  ].join("\n");
}

/** A SKILL.md without its frontmatter. */
const body = (path: string) =>
  readFileSync(path, "utf8")
    .replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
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
 * The installed skills that fit the project, for the agent to choose among when Loadken knows only
 * its language. Each gets an equal share of `room`, its name and file always included.
 */
export function catalogText(fitting: LocalSkill[], others: LocalSkill[], room: number): string {
  if (!fitting.length) return "";
  const tail = others.length
    ? [
        `Loadken: also installed, but made for another stack than this project's, so probably no help here: ${and(names(others))}.`,
      ]
    : [];
  const bare = fitting.map(({ id, path }) => `- ${id.replace("skill:", "")} (${path})`);
  const fixed = [SESSION_CATALOG, ...bare, ...tail].join("\n").length;
  const share = Math.min(160, Math.floor((room - fixed - fitting.length * 2) / fitting.length));
  const lines =
    share > 20
      ? fitting.map(({ id, description, path }) => {
          const said =
            description.length > share ? `${description.slice(0, share - 1)}…` : description;
          return `- ${id.replace("skill:", "")}: ${said} (${path})`;
        })
      : bare;
  const text = [SESSION_CATALOG, ...lines, ...tail].join("\n");
  // Too many to fit even by name: the agent still has the ones that do.
  return text.length <= room
    ? text
    : [SESSION_CATALOG, ...bare].join("\n").slice(0, Math.max(0, room));
}

/** The skills Loadken may suggest: not the always-on or essential ones, from the chosen sources. */
function candidates(skills: LocalSkill[], config: ReturnType<typeof loadConfig>) {
  const name = ({ id }: LocalSkill) => id.replace("skill:", "");
  return skills.filter(
    (skill) =>
      !config.always.includes(name(skill)) &&
      !config.essentials.includes(name(skill)) &&
      config.sources.includes(skill.scope) &&
      // Loadken already does what it does.
      skill.id !== "skill:find-skills",
  );
}

/** The candidates that fit the project, when Loadken knows only its language; otherwise null. */
function projectCatalog(profile: ProjectProfile, skills: LocalSkill[]) {
  if (!knowsOnlyLanguage(projectTechnologies(profile))) return null;
  const fitting = fitsProject(profile, skills);
  return { fitting, others: skills.filter((skill) => !fitting.includes(skill)) };
}

/**
 * Answers the SessionStart hook: the always-on skills, the essentials described once so that
 * prompts only name them, and the names that match no skill. The text that goes before it takes
 * `reserved` characters.
 */
function sessionStart(cwd: string, reserved: number): Answer {
  const config = loadConfig(cwd);
  const { always } = config;
  const installed = localSkills(cwd);
  const skills = installed.filter(({ id }) => always.includes(id.replace("skill:", "")));
  const essentials = installed.filter(({ id }) =>
    config.essentials.includes(id.replace("skill:", "")),
  );
  const found = names(skills);
  const absent = always.filter((name) => !found.includes(name));
  const before = essentials.length ? [SESSION_ESSENTIALS, ...list(essentials)].join("\n") : "";
  const opening = [
    before,
    session(
      // In the user's order, which is the order they fit in.
      always.flatMap((name) => {
        const skill = skills.find(({ id }) => id === `skill:${name}`);
        return skill ? [{ name, path: skill.path, text: body(skill.path) }] : [];
      }),
      reserved + before.length + 1,
    ),
  ]
    .filter(Boolean)
    .join("\n");
  const catalog = projectCatalog(profileProject(cwd), candidates(installed, config));
  const additionalContext = [
    opening,
    catalog
      ? catalogText(catalog.fitting, catalog.others, SESSION_BUDGET - reserved - opening.length - 1)
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  const message = [
    ...(found.length ? [`Loadken · always: ${found.join(", ")} · ${SITE}`] : []),
    ...(absent.length
      ? [
          `Loadken: ${and(absent)} ${absent.length > 1 ? "are" : "is"} set to always, but no installed skill has that name. Check loadken.json and ~/.loadken.json.`,
        ]
      : []),
  ].join("\n");
  return { context: additionalContext, message };
}

const SILENT: Answer = { context: "", message: "" };

/**
 * What Loadken says to an event, whatever the agent. A newer version goes first: once a day the way
 * the agent `announce`s it, and in one line in the other sessions.
 */
export function answer(
  { kind, prompt, cwd, replayed }: HookEvent,
  announce: Adapter["announce"],
): Answer {
  if (replayed) return SILENT;
  const latest = newerVersion();
  const isAnnounced = latest !== null && claimDaily("announcedAt");
  const request = isAnnounced ? `${updateRequest(latest)}\n` : "";
  const { context, message } =
    kind === "prompt" ? promptSubmit(prompt, cwd) : sessionStart(cwd, request.length);
  const update = isAnnounced
    ? announce(latest)
    : latest && kind === "start"
      ? updateNotice(latest)
      : "";
  return {
    context: (request + context).trimEnd(),
    message: [update, message].filter(Boolean).join("\n"),
  };
}

/**
 * Answers the hook of `agent`, given what it sent on stdin. A hook for all the user's projects
 * (`global`) says nothing in a project that has its own: the agent runs both.
 */
export function hook(input: Record<string, unknown>, agent = "claude-code", global = false) {
  const adapter = adapterFor(agent);
  const event = adapter.parse(input);
  // Agents leave cwd out when a session has no folder: the hook runs in theirs.
  const normalized = event && { ...event, cwd: event.cwd || process.cwd() };
  const connected = AGENTS.find(({ id }) => id === agent);
  const isShadowed =
    global && normalized !== null && connected && hasOwnHooks(normalized.cwd, connected);
  return adapter.render(
    normalized,
    normalized && !isShadowed ? answer(normalized, adapter.announce) : SILENT,
  );
}

function promptSubmit(prompt: string, cwd: string): Answer {
  const config = loadConfig(cwd);
  const skills = localSkills(cwd);
  const isAlways = ({ id }: LocalSkill) => config.always.includes(id.replace("skill:", ""));
  const profile = profileProject(cwd);
  const catalog = projectCatalog(profile, candidates(skills, config));
  const { tasks, areas } = describeRequest(prompt);
  const isTask = tasks.length + areas.length > 0;
  const always = skills.filter(isAlways);
  const isEssential = ({ id }: LocalSkill) => config.essentials.includes(id.replace("skill:", ""));
  // A thanks or a "go on" is not a request an essential could help with.
  const isRequest = isTask || prompt.trim().split(/\s+/).length >= 3;
  const essentials = isRequest ? skills.filter(isEssential) : [];
  // Knowing only the language, Loadken leaves the choice to the agent: it reads the prompt better.
  const { suggested, excluded } = catalog
    ? { suggested: [], excluded: [] }
    : shortlist(prompt, profile, candidates(skills, config));
  const additionalContext = recommend({
    read: { technologies: [...projectTechnologies(profile)], tasks, areas },
    always,
    essentials,
    suggested,
    catalog: Boolean(catalog?.fitting.length) && isRequest,
    excluded,
    ask: config.ask,
    search:
      config.sources.includes("skills.sh") && isTask
        ? `node "${process.argv[1]?.replaceAll("\\", "/")}" search`
        : undefined,
  });
  return { context: additionalContext, message: notice({ always, suggested }) };
}
