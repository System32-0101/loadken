/**
 * An experiment for eval/agent.ts: Loadken knows the environment, and the agent reads the prompt.
 * The session start lists the installed skills that fit the project's technologies, and each prompt
 * only asks the agent to choose among them. No intent is read from the prompt.
 *
 *   bun eval/agent.ts --label environment --ask --hook "bun /abs/path/eval/hook-environment.ts"
 */
import { fitsProject, profileProject, projectTechnologies } from "@loadken/core";
import { localSkills } from "@loadken/providers";
import { loadConfig } from "../packages/cli/src/config.ts";

/** Claude Code cuts a hook's text at 10,000 characters. */
const BUDGET = 9500;

const ASK =
  "If any of them would help with this request, your first step is to ask the user which ones to use, before you explore or change anything: one multiple-choice question, up to 4 options, the most useful first and marked as recommended, each saying in plain words what it adds. Then read the files of the chosen ones and do the task. Don't ask again about skills the user already chose or declined.";

const CHOOSE = "If one of them would help with this request, read its file before you start.";

const input = JSON.parse(await Bun.stdin.text()) as {
  hook_event_name?: string;
  source?: string;
  cwd: string;
};
const { cwd } = input;
const config = loadConfig(cwd);
const name = (id: string) => id.replace("skill:", "");

if (input.hook_event_name === "SessionStart") {
  if (input.source === "resume" || input.source === "fork") process.exit(0);
  const profile = profileProject(cwd);
  const technologies = [...projectTechnologies(profile)];
  const skills = localSkills(cwd).filter(
    ({ id, scope }) =>
      config.sources.includes(scope) &&
      !config.always.includes(name(id)) &&
      !config.essentials.includes(name(id)),
  );
  const fitting = fitsProject(profile, skills);
  const others = skills.filter((skill) => !fitting.includes(skill));
  const head = [
    technologies.length ? `Loadken: this is a ${technologies.join(", ")} project.` : "",
    "Loadken: installed skills that fit this project's technologies. For each request, choose the ones that would help with it, if any.",
  ].filter(Boolean);
  const tail = others.length
    ? [
        `Loadken: also installed, but made for another stack than this project's, so probably no help here: ${others.map(({ id }) => name(id)).join(", ")}.`,
      ]
    : [];
  // Every skill gets the same share of what is left, its name and file always included.
  const fixed = [...head, ...tail].join("\n").length;
  const lines = fitting.map(({ id, path }) => `- ${name(id)} (${path})`);
  const room = BUDGET - fixed - lines.join("\n").length - fitting.length * 2;
  // At most as long as the descriptions Loadken lists today, for a fair comparison.
  const share = Math.min(160, Math.max(0, Math.floor(room / Math.max(fitting.length, 1))));
  const listed = fitting.map(({ id, path, description }) => {
    const said = description.length > share ? `${description.slice(0, share - 1)}…` : description;
    return share > 20 ? `- ${name(id)}: ${said} (${path})` : `- ${name(id)} (${path})`;
  });
  const additionalContext = [...head, ...listed, ...tail].join("\n");
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext } }),
  );
} else {
  const additionalContext = `Loadken: the installed skills that fit this project are listed at the start of the session. ${config.ask ? ASK : CHOOSE}`;
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext },
    }),
  );
}
