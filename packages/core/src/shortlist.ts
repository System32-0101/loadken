import { AREAS, type Intent, normalize } from "@loadken/taxonomy";
import { classifyIntents } from "./intent.ts";
import type { ProjectProfile } from "./profile.ts";
import { projectTechnologies, slotOf, stackOf, technologiesIn } from "./technology.ts";

export interface Resource {
  /** Kind and name, such as "skill:nestjs-auth" or "docs:react". */
  id: string;
  description: string;
}

/** Words too common to say what a text is about, in English and Spanish, without accents. */
const COMMON = new Set(
  `this that these those with without from into when what which while where your yours have
  will would should could about after before also only more most than then them they their
  there here does done make made using used uses like need needs want just very each every
  other some such over under work works working file files code thing things please thanks
  esta este esto estos estas para pero como cuando donde porque todo todos toda todas cada
  tiene tienen hace hacer sobre entre desde hasta solo tambien algo otra otro otros gracias`.split(
    /\s+/,
  ),
);

const words = (text: string) =>
  new Set((normalize(text).match(/[a-z\d]{4,}/g) ?? []).filter((word) => !COMMON.has(word)));

/** How much of a text is about each intent. Long descriptions touch many, so they add up to 1. */
function focus(text: string): Partial<Record<Intent, number>> {
  const found = Object.entries(classifyIntents(text));
  const total = found.reduce((sum, [, weight]) => sum + weight, 0);
  return Object.fromEntries(found.map(([intent, weight]) => [intent, weight / total]));
}

/**
 * What a resource's name says, as words. "Go" is too common a word for the taxonomy, so it counts
 * as the language only when it opens the name and the description says it too: go-gin, but not
 * go-to-market.
 */
function nameOf({ id, description }: Resource): string {
  const [, slug = ""] = id.split(":");
  const isGo = /^go-(?!to-|live\b)/.test(slug) && /\bGo\b/.test(description);
  return (isGo ? `golang${slug.slice(2)}` : slug).replaceAll("-", " ");
}

/** How much an area counts next to a task, such as frontend in "test the header menu". */
const AREA_WEIGHT = 0.3;

const isTask = (intent: Intent) => !AREAS.includes(intent);

/** Slots a description can name many of without being about them. */
const BROAD: string[] = ["language", "cloud"];

/** The prompt's intents. When it asks for a task, the area it happens in only breaks ties. */
function taskFirst(found: Partial<Record<Intent, number>>): [Intent, number][] {
  const intents = Object.entries(found) as [Intent, number][];
  const hasTask = intents.some(([intent]) => isTask(intent));
  return intents.map(([intent, weight]) => [
    intent,
    hasTask && !isTask(intent) ? weight * AREA_WEIGHT : weight,
  ]);
}

/**
 * Share of the best score a resource needs to be listed. A short list works better: with one clear
 * skill the agent reads it, with many it explores the code instead (eval/agent.ts).
 */
const CUT = 0.5;

export interface Shortlist<T> {
  /** Resources that fit the project, the most likely to help with the prompt first. */
  suggested: T[];
  /** Resources the prompt asks for, but made for an alternative to what the project uses. */
  excluded: T[];
}

/**
 * Whether a resource fits the technologies at hand, and whether it is made for an alternative to
 * one of them: Jest when the project uses Vitest.
 */
function stackFit(resource: Resource, project: Set<string>, available: Set<string>) {
  const [kind] = resource.id.split(":");
  const name = nameOf(resource);
  // Docs are about one technology, even one with no alternatives, such as Commander.
  const named = kind === "docs" ? technologiesIn(name) : stackOf(name);
  // A description lists languages and clouds it also covers: "npm, pip and cargo".
  const specific = named.length
    ? named
    : stackOf(resource.description).filter((id) => !BROAD.includes(slotOf(id) ?? ""));
  const rivals = specific.filter(
    (id) =>
      !available.has(id) &&
      [...project].some((used) => slotOf(used) === slotOf(id)) &&
      !specific.some((other) => available.has(other) && slotOf(other) === slotOf(id)),
  );
  const competes = rivals.length
    ? rivals.some((id) => !BROAD.includes(slotOf(id) ?? ""))
      ? ("narrow" as const)
      : ("broad" as const)
    : false;
  // A name pairs what it is for: Next.js on Cloudflare needs both.
  const covered = named.length
    ? named.every((id) => available.has(id))
    : specific.some((id) => available.has(id));
  // A new project has no stack to compare with.
  const fits = !project.size || !specific.length || (!competes && covered);
  return { fits, competes };
}

/** The resources that fit the project's technologies, whatever the prompt asks. */
export function fitsProject<T extends Resource>(profile: ProjectProfile, resources: readonly T[]) {
  const project = projectTechnologies(profile);
  return resources.filter((resource) => stackFit(resource, project, project).fits);
}

/**
 * Resources worth offering for a prompt, and those it asks for that are made for another stack.
 */
export function shortlist<T extends Resource>(
  prompt: string,
  profile: ProjectProfile,
  resources: readonly T[],
  limit = 8,
): Shortlist<T> {
  const project = projectTechnologies(profile);
  const available = new Set([...project, ...technologiesIn(prompt)]);
  const intents = taskFirst(classifyIntents(prompt));
  const tasks = intents.map(([id]) => id).filter(isTask);
  const promptWords = words(prompt);
  const sameIntent = (text: string, only: (intent: Intent) => boolean = () => true) => {
    const about = focus(text);
    return intents
      .filter(([id]) => only(id))
      .reduce((sum, [id, weight]) => sum + weight * (about[id] ?? 0), 0);
  };

  const scored = resources.map((resource) => {
    const [kind] = resource.id.split(":");
    const name = nameOf(resource);
    const text = `${name} ${resource.description}`;
    const { fits, competes } = stackFit(resource, project, available);
    // Made for something the project uses, even something with no alternatives, like Tailwind.
    const inStack = technologiesIn(kind === "docs" ? name : text).some((id) => available.has(id));

    // The name says what a resource is for better than a long description does.
    // The word "documentation" in the description of some docs says nothing about the task.
    const sharedIntent = (only?: (intent: Intent) => boolean) =>
      sameIntent(name, only) + (kind === "docs" ? 0 : sameIntent(resource.description, only));
    const intent = sharedIntent();
    // The task of the prompt it helps with most: in "audit the SEO and write a post", SEO or writing.
    const lead = tasks
      .map((task) => [task, sharedIntent((id) => id === task)] as const)
      .filter(([, weight]) => weight > 0)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    // One shared word says little in a short prompt: "dark mode" is not about every other mode.
    const sameWords = words(text).intersection(promptWords).size / Math.max(promptWords.size, 4);
    // Made for this stack: worth offering for any task, even when its intent was missed.
    const stack = inStack && intents.length ? 0.2 : 0;
    // Sharing only the area says little: "frontend" alone fits every frontend skill there is.
    if (!inStack && !sameWords && !sharedIntent(isTask))
      return { resource, fits, competes, lead, score: 0 };
    return { resource, fits, competes, lead, score: intent + sameWords + stack };
  });

  const fitting = scored.filter(({ fits }) => fits);
  const best = Math.max(...(fitting.length ? fitting : scored).map(({ score }) => score));
  const listed = (keep: (item: (typeof scored)[number]) => boolean, cut: number) =>
    scored
      .filter((item) => keep(item) && item.score > 0 && item.score >= best * cut)
      .sort((a, b) => b.score - a.score);
  const suggested = listed(({ fits }) => fits, CUT);
  // The best for each task first, so a request with two tasks gets help with both near the top.
  const leaders = suggested.filter(
    (item, index) => item.lead && suggested.findIndex(({ lead }) => lead === item.lead) === index,
  );
  return {
    suggested: [...leaders, ...suggested.filter((item) => !leaders.includes(item))]
      .slice(0, limit)
      .map(({ resource }) => resource),
    // Worth a warning only when the agent could take it for the right one: Jest for Vitest.
    // Never for a language or a cloud: a repository can hold more than one.
    excluded: listed(({ competes, lead }) => competes === "narrow" && Boolean(lead), 0.5)
      .slice(0, 3)
      .map(({ resource }) => resource),
  };
}
