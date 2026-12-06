import { recommend } from "../packages/cli/src/hook.ts";
import {
  describeRequest,
  profileProject,
  projectTechnologies,
  shortlist,
} from "../packages/core/src/index.ts";
import type { Resource } from "./catalog.ts";

export interface Selection {
  /** Selected resources, best first. */
  ids: string[];
  /** Text the agent would receive. */
  text: string;
}

export type Selector = (input: {
  prompt: string;
  projectDir: string;
  catalog: readonly Resource[];
}) => Selection | Promise<Selection>;

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\d]{3,}/gu));

/** Counts words shared with the prompt. The floor any real ranking has to beat. */
export const keywordSelector: Selector = ({ prompt, catalog }) => {
  const wanted = words(prompt);
  const selected = catalog
    .map((resource) => ({
      resource,
      score: words(`${resource.id} ${resource.description}`).intersection(wanted).size,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ resource }) => resource);

  return {
    ids: selected.map(({ id }) => id),
    text: selected.map(({ id, description }) => `- ${id}: ${description}`).join("\n"),
  };
};

export const loadkenSelector: Selector = ({ prompt, projectDir, catalog }) => {
  const profile = profileProject(projectDir);
  const selected = shortlist(prompt, profile, catalog);
  return {
    ids: selected.map(({ id }) => id),
    text: recommend({
      read: { technologies: [...projectTechnologies(profile)], ...describeRequest(prompt) },
      always: [],
      suggested: selected.map((resource) => ({ ...resource, path: resource.id, scope: "project" })),
      ask: true,
    }),
  };
};
