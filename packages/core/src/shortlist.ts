import { AREAS, type Intent, normalize } from "@loadken/taxonomy";
import { classifyIntents } from "./intent.ts";
import type { ProjectProfile } from "./profile.ts";
import { projectTechnologies, stackOf, technologiesIn } from "./technology.ts";

export interface Resource {
  /** Kind and name, such as "skill:nestjs-auth" or "docs:react". */
  id: string;
  description: string;
}

const words = (text: string) => new Set(normalize(text).match(/[a-z\d]{4,}/g));

/** How much of a text is about each intent. Long descriptions touch many, so they add up to 1. */
function focus(text: string): Partial<Record<Intent, number>> {
  const found = Object.entries(classifyIntents(text));
  const total = found.reduce((sum, [, weight]) => sum + weight, 0);
  return Object.fromEntries(found.map(([intent, weight]) => [intent, weight / total]));
}

/** How much an area counts next to a task, such as frontend in "test the header menu". */
const AREA_WEIGHT = 0.3;

const isTask = (intent: Intent) => !AREAS.includes(intent);

/** The prompt's intents. When it asks for a task, the area it happens in only breaks ties. */
function taskFirst(found: Partial<Record<Intent, number>>): [Intent, number][] {
  const intents = Object.entries(found) as [Intent, number][];
  const hasTask = intents.some(([intent]) => isTask(intent));
  return intents.map(([intent, weight]) => [
    intent,
    hasTask && !isTask(intent) ? weight * AREA_WEIGHT : weight,
  ]);
}

/** Resources that fit the project, the most likely to help with the prompt first. */
export function shortlist<T extends Resource>(
  prompt: string,
  profile: ProjectProfile,
  resources: readonly T[],
  limit = 8,
): T[] {
  const project = projectTechnologies(profile);
  const available = new Set([...project, ...technologiesIn(prompt)]);
  const intents = taskFirst(classifyIntents(prompt));
  const promptWords = words(prompt);
  const sameIntent = (text: string, only: (intent: Intent) => boolean = () => true) => {
    const about = focus(text);
    return intents
      .filter(([id]) => only(id))
      .reduce((sum, [id, weight]) => sum + weight * (about[id] ?? 0), 0);
  };

  const scored = resources.map((resource) => {
    const [kind, slug = ""] = resource.id.split(":");
    const name = slug.replaceAll("-", " ");
    const text = `${name} ${resource.description}`;
    // Docs are about one technology, even one with no alternatives, such as Commander.
    const named = kind === "docs" ? technologiesIn(name) : stackOf(name);
    const specific = named.length ? named : stackOf(resource.description);
    // A new project has no stack to compare with.
    if (project.size && specific.length && !specific.some((id) => available.has(id))) {
      return { resource, score: 0 };
    }
    // Made for something the project uses, even something with no alternatives, like Tailwind.
    const inStack = technologiesIn(kind === "docs" ? name : text).some((id) => available.has(id));

    // The name says what a resource is for better than a long description does.
    // The word "documentation" in the description of some docs says nothing about the task.
    const sharedIntent = (only?: (intent: Intent) => boolean) =>
      sameIntent(name, only) + (kind === "docs" ? 0 : sameIntent(resource.description, only));
    const intent = sharedIntent();
    // One shared word says little in a short prompt: "dark mode" is not about every other mode.
    const sameWords = words(text).intersection(promptWords).size / Math.max(promptWords.size, 4);
    // Made for this stack: worth offering for any task, even when its intent was missed.
    const stack = inStack && intents.length ? 0.2 : 0;
    // Sharing only the area says little: "frontend" alone fits every frontend skill there is.
    if (!inStack && !sameWords && !sharedIntent(isTask)) return { resource, score: 0 };
    return { resource, score: intent + sameWords + stack };
  });

  const best = Math.max(...scored.map(({ score }) => score));
  return scored
    .filter(({ score }) => score > 0 && score >= best * 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ resource }) => resource);
}
