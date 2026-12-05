import { readFrontmatter } from "./frontmatter.ts";

const RISKS = ["safe", "low", "medium", "high", "critical"] as const;

export interface RemoteSkill {
  name: string;
  /** GitHub repository, such as "vercel-labs/agent-skills". */
  source: string;
  installs: number;
  description: string;
  /** The worst result of its security audits. */
  risk: (typeof RISKS)[number] | "unknown";
}

const API = "https://skills.sh/api";
// Where the official installer gets its security warnings.
const AUDITS = "https://add-skill.vercel.sh/audit";
const MIN_INSTALLS = 1000;
const MAX_RESULTS = 4;

// These values end up in a command the agent runs, so anything unusual is left out.
const SAFE_SOURCE = /^\w[\w.-]*\/[\w.][\w.-]*$/;
const SAFE_NAME = /^\w[\w.-]*$/;

interface SearchResult {
  skillId: string;
  source: string;
  installs: number;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

async function describe(source: string, name: string): Promise<string> {
  try {
    const { files } = await getJson<{ files: { path: string; contents: string }[] }>(
      `${API}/download/${source}/${name}`,
    );
    const skill = files.find(({ path }) => path === "SKILL.md");
    return readFrontmatter(skill?.contents ?? "")?.description ?? "";
  } catch {
    return "";
  }
}

async function audit(source: string, name: string): Promise<RemoteSkill["risk"]> {
  try {
    const audits = await getJson<Record<string, Record<string, { risk: string }>>>(
      `${AUDITS}?source=${encodeURIComponent(source)}&skills=${name}`,
    );
    const found = Object.values(audits[name] ?? {}).map(({ risk }) => risk);
    return RISKS.findLast((risk) => found.includes(risk)) ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Popular skills from skills.sh, without the installed ones or those an audit finds dangerous. */
export async function searchSkills(query: string, installed: string[]): Promise<RemoteSkill[]> {
  const { skills } = await getJson<{ skills: SearchResult[] }>(
    `${API}/search?q=${encodeURIComponent(query)}&limit=20`,
  );
  const popular = skills.filter(
    ({ skillId, source, installs }) =>
      installs >= MIN_INSTALLS &&
      SAFE_NAME.test(skillId) &&
      SAFE_SOURCE.test(source) &&
      !installed.includes(skillId),
  );
  const audited = await Promise.all(
    popular.map(async (skill) => ({ ...skill, risk: await audit(skill.source, skill.skillId) })),
  );

  return Promise.all(
    audited
      .filter(({ risk }) => risk !== "high" && risk !== "critical")
      .slice(0, MAX_RESULTS)
      .map(async ({ skillId, source, installs, risk }) => ({
        name: skillId,
        source,
        installs,
        risk,
        description: await describe(source, skillId),
      })),
  );
}
