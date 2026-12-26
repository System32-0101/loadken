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
import { type Config, loadConfig, type Settings } from "./config.ts";
import { shorten } from "./text.ts";
import { claimDaily, newerVersion, updateNotice, updateRequest } from "./update.ts";

interface Recommendation {
  /** What Loadken read: the project's technologies, and what the request asks to do and where. */
  read?: { technologies: string[]; tasks: string[]; areas: string[] };
  always: LocalSkill[];
  /** Skills to ask the user about in every request, before any other. */
  everAsk?: LocalSkill[];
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

const EVER_ASK =
  "Loadken: ever-ask skills, described at the start of the session. The user wants to be asked about them in every request.";

const SESSION_EVER_ASK =
  "Loadken: ever-ask skills. The user wants to be asked about them in every request, and Loadken names them again in each one.";

const ESSENTIAL =
  "Loadken: essential skills the user chose for any project, described at the start of the session.";

/** Not with ever-ask skills in the same question: those go first. */
const ESSENTIAL_FIRST = `${ESSENTIAL} When one fits this request, put it first.`;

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

const STOP = `"Don't ask again this session"`;

/**
 * The question of a request with ever-ask skills, alone or together with the `others` on offer.
 * The user's last word on them lives in the agent's context: Loadken keeps nothing. Agents run this
 * hook for messages nobody typed too, and don't say which: a question there would wait for an answer
 * that may never come.
 */
const askEver = (others: boolean) =>
  [
    `Unless the user already picked ${STOP} in this session, or didn't type this message (a scheduled or /loop run, a report from a background task or another agent), your first step is to ask them which skills to use, before you explore or change anything. Ask in every request they type, even if you asked in an earlier one or think the ever-ask skills won't help.`,
    `Ask one multiple-choice question that allows several answers, with up to 4 options, each saying in plain words what it adds, and mark as recommended the ones that would help: first all the ever-ask skills, ${others ? "then the essential or suggested ones that would help with this request, " : ""}then "Not this time" if there is room, and always last ${STOP}. If the ever-ask skills don't fit, split them into more questions in the same dialog, with that last option only in the last one. Then read the files of the chosen ones and do the task.`,
    `Once the user picks ${STOP}, what they marked along with it, those skills or none, is their choice for the rest of the session: use those in every request, and don't ask about skills again.`,
    ...(others
      ? [
          "From then on, read the file of an essential or suggested skill that would help without asking. Until then, leave out of the question the essential or suggested skills the user already chose or declined.",
        ]
      : []),
  ].join(" ");

const SUBAGENT_OFFER =
  "Loadken: skills the user chose for this agent, to use when they help. You can't ask the user about them: before you start, read the files of the ones that would help with your task, and ignore the others.";

const SESSION =
  "Loadken: the user wants these skills in every request of this session. They are already chosen, so don't ask about them: follow their instructions from the first prompt on.";

const TOO_LONG =
  "Loadken: these skills are also always on, but too long to include here. Read their files now, before you answer:";

/** Claude Code cuts a hook's text at 10,000 characters and keeps the rest in a file nobody reads. */
const SESSION_BUDGET = 9500;

/** With ever-ask skills, the user can have stopped the questions about skills. */
const discover = (search: string, asksEver: boolean) =>
  `${asksEver ? `Unless the user already picked ${STOP}: if` : "If"} this request is more than a small change and no installed skill covers its main topic, look for one before anything else: ${search} "<2 to 4 English words about the topic>". Offer the user what fits in one multiple-choice question, together with any useful skill above, saying where each one comes from. Don't search twice for the same topic, and use this instead of the find-skills skill: it also checks security audits.`;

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
 * Essentials and ever-ask skills are left out: they are on offer in almost every prompt, so naming
 * them says nothing.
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
  everAsk = [],
  essentials = [],
  suggested,
  catalog = false,
  excluded = [],
  ask,
  search,
}: Recommendation): string {
  const offers = essentials.length + suggested.length > 0 || catalog;
  const asksEver = everAsk.length > 0;
  // One question for all, unless the agent chooses among the others.
  const isJoint = asksEver && offers && ask;
  const asks = asksEver || (offers && ask) || Boolean(search);
  const says = always.length > 0 || asksEver || offers || excluded.length > 0 || Boolean(search);
  const frame = read && says ? framing(read) : "";
  return [
    ...(frame ? [frame] : []),
    ...(always.length ? [ALWAYS, ...brief(always)] : []),
    ...(asksEver ? [EVER_ASK, ...brief(everAsk)] : []),
    ...(asksEver && !isJoint ? [askEver(false)] : []),
    ...(essentials.length ? [isJoint ? ESSENTIAL : ESSENTIAL_FIRST, ...brief(essentials)] : []),
    ...(catalog ? [CATALOG] : suggested.length ? [SUGGESTED, ...list(suggested)] : []),
    ...(isJoint ? [askEver(true)] : offers ? [ask ? ASK : CHOOSE] : []),
    ...unfit(excluded),
    ...(search ? [...(offers || asksEver ? [] : [NONE]), discover(search, asksEver)] : []),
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

const isIn =
  (chosen: readonly string[]) =>
  ({ id }: LocalSkill) =>
    chosen.includes(id.replace("skill:", ""));

/** The skills Loadken may suggest: none of those the user set, and from the chosen sources. */
function candidates(skills: LocalSkill[], { always, everAsk, essentials, sources }: Settings) {
  const isSet = isIn([...always, ...everAsk, ...essentials]);
  return skills.filter(
    (skill) =>
      !isSet(skill) &&
      sources.includes(skill.scope) &&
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

/** Skills under what Loadken says of them, or nothing without skills. */
const described = (title: string, skills: LocalSkill[]) =>
  skills.length ? [title, ...list(skills)] : [];

/**
 * Answers the start of a session, or of a subagent with a skill set: the always-on skills, and the
 * ever-ask and essential ones described once, so that prompts only name them. A subagent gets
 * nothing else, and chooses among those: it can't ask. The user sees the skill set in use and the
 * names that match no skill. The text that goes before it takes `reserved` characters.
 */
function sessionStart(cwd: string, config: Config, subagent: boolean, reserved: number): Answer {
  const installed = localSkills(cwd);
  const found = names(installed.filter(isIn(config.always)));
  const everAsk = installed.filter(isIn(config.everAsk));
  const essentials = installed.filter(isIn(config.essentials));
  const before = (
    subagent
      ? described(SUBAGENT_OFFER, [...everAsk, ...essentials])
      : [...described(SESSION_EVER_ASK, everAsk), ...described(SESSION_ESSENTIALS, essentials)]
  ).join("\n");
  const opening = [
    before,
    session(
      // In the user's order, which is the order they fit in.
      config.always.flatMap((name) => {
        const skill = installed.find(({ id }) => id === `skill:${name}`);
        return skill ? [{ name, path: skill.path, text: body(skill.path) }] : [];
      }),
      reserved + before.length + 1,
    ),
  ]
    .filter(Boolean)
    .join("\n");
  const catalog = subagent
    ? null
    : projectCatalog(profileProject(cwd), candidates(installed, config));
  const context = [
    opening,
    catalog
      ? catalogText(catalog.fitting, catalog.others, SESSION_BUDGET - reserved - opening.length - 1)
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  const inUse = [
    ...(config.agent ? [`skill set: ${config.agent}`] : []),
    ...(found.length ? [`always: ${found.join(", ")}`] : []),
  ];
  const message = [
    ...(inUse.length ? [`Loadken · ${inUse.join(" · ")} · ${SITE}`] : []),
    ...(["always", "everAsk"] as const).flatMap((setting) => {
      const absent = config[setting].filter((name) => !installed.some(isIn([name])));
      return absent.length
        ? [
            `Loadken: ${and(absent)} ${absent.length > 1 ? "are" : "is"} set to ${setting}, but no installed skill has that name. Check loadken.json and ~/.loadken.json.`,
          ]
        : [];
    }),
  ].join("\n");
  return { context, message };
}

const SILENT: Answer = { context: "", message: "" };

/**
 * What Loadken says to an event, whatever the agent. A newer version goes first: once a day the way
 * the agent `announce`s it, and in one line in the other sessions. Not in a subagent, which would
 * use up the day's announcement where the user may not see it.
 */
export function answer(
  { kind, prompt, cwd, replayed, agent, subagent = false }: HookEvent,
  announce: Adapter["announce"],
): Answer {
  if (replayed) return SILENT;
  const config = loadConfig(cwd, agent);
  if (subagent) {
    // Before reading any skill: the hook runs in every subagent, and few have a skill set.
    if (!config.agent) return SILENT;
    return kind === "prompt"
      ? promptSubmit(prompt, cwd, config, true)
      : sessionStart(cwd, config, true, 0);
  }
  const latest = newerVersion();
  const isAnnounced = latest !== null && claimDaily("announcedAt");
  const request = isAnnounced ? `${updateRequest(latest)}\n` : "";
  const { context, message } =
    kind === "prompt"
      ? promptSubmit(prompt, cwd, config, false)
      : sessionStart(cwd, config, false, request.length);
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

function promptSubmit(prompt: string, cwd: string, config: Config, subagent: boolean): Answer {
  const skills = localSkills(cwd);
  const profile = profileProject(cwd);
  const catalog = projectCatalog(profile, candidates(skills, config));
  const { tasks, areas } = describeRequest(prompt);
  const isTask = tasks.length + areas.length > 0;
  // A thanks or a "go on" is not a request: there is nothing to ask about or to offer.
  const isRequest = isTask || prompt.trim().split(/\s+/).length >= 3;
  const always = skills.filter(isIn(config.always));
  const essentials = isRequest ? skills.filter(isIn(config.essentials)) : [];
  // Knowing only the language, Loadken leaves the choice to the agent: it reads the prompt better.
  const { suggested, excluded } = catalog
    ? { suggested: [], excluded: [] }
    : shortlist(prompt, profile, candidates(skills, config));
  // With any suggestion too, however short the prompt: only their question can be stopped.
  const everAsk = isRequest || suggested.length ? skills.filter(isIn(config.everAsk)) : [];
  const additionalContext = recommend({
    read: { technologies: [...projectTechnologies(profile)], tasks, areas },
    always,
    // A subagent can't ask the user, not even which skill to install: it chooses among them all.
    everAsk: subagent ? [] : everAsk,
    essentials: subagent ? [...everAsk, ...essentials] : essentials,
    suggested,
    // The start of a subagent lists no catalog.
    catalog: Boolean(catalog?.fitting.length) && isRequest && !subagent,
    excluded,
    ask: config.ask && !subagent,
    search:
      config.sources.includes("skills.sh") && isTask && !subagent
        ? `node "${process.argv[1]?.replaceAll("\\", "/")}" search`
        : undefined,
  });
  return { context: additionalContext, message: notice({ always, suggested }) };
}
