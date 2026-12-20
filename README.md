<div align="center">

<img src="https://raw.githubusercontent.com/System32-0101/loadken/main/.github/assets/logo.svg" alt="Loadken" width="96" height="96">

# Loadken

**The right skill for every prompt.**

Loadken reads your project and your prompt, and gives your coding agent the skills that fit the task. The rest stay out of its context.

<a href="https://www.npmjs.com/package/loadken"><img src="https://img.shields.io/npm/v/loadken/alpha?style=flat-square&color=fbff28&label=npm" alt="npm version"></a>
<a href="https://www.npmjs.com/package/loadken"><img src="https://img.shields.io/npm/dm/loadken?style=flat-square&color=fbff28" alt="npm downloads"></a>
<a href="https://github.com/System32-0101/loadken/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/System32-0101/loadken/ci.yml?branch=main&style=flat-square&label=CI" alt="CI"></a>
<a href="https://www.npmjs.com/package/loadken"><img src="https://img.shields.io/node/v/loadken?style=flat-square&color=101312" alt="Node version"></a>
<a href="#agents"><img src="https://img.shields.io/badge/works_with-Claude_Code_%C2%B7_Codex_%C2%B7_Antigravity-101312?style=flat-square" alt="Works with Claude Code, Codex and Antigravity"></a>
<a href="#license"><img src="https://img.shields.io/badge/license-FSL--1.1--MIT-101312?style=flat-square" alt="License: FSL-1.1-MIT"></a>

[Website](https://loadken.dmrstudio.dev) · [Docs](https://dmrstudio.gitbook.io/loadken/docs) · [Changelog](https://dmrstudio.gitbook.io/loadken/docs/changelog) · [Roadmap](https://dmrstudio.gitbook.io/loadken/docs/changelog/roadmap)

</div>

> [!NOTE]
> Loadken is in **alpha**. Expect rough edges.

## Why

Skills teach a coding agent how to do a task well, but you have to know which ones exist and remember to ask for them. Install too many and they crowd the agent's context; install too few and it works without them.

Loadken does the remembering. Write a normal prompt, and before your agent starts, it hears which of your skills fit this project and this request, and which ones to leave alone.

## Install

Run it in your project. It needs Node 22 or later.

```sh
npx loadken@alpha
```

<details>
<summary>With pnpm or Bun</summary>

```sh
pnpm dlx loadken@alpha
bunx loadken@alpha
```

</details>

It asks which agents you use, how to suggest skills, and which [essential skills](#essential-skills) to install. Then open a new session in your agent and write any prompt, with no skill names.

Run the same command again to see how Loadken is set up, change its settings, update it or turn it off. Full guide: [Install](https://dmrstudio.gitbook.io/loadken/docs/getting-started/install).

## What your agent gets

You write:

```text
Add JWT authentication with refresh tokens
```

Your agent receives your prompt as you wrote it, plus this context (skill names are an example):

```text
Loadken: this is a nestjs, mongoose, mongodb, jest, typescript, javascript project, and the request is about security in the backend.
Loadken: essential skills the user chose for any project. When one fits this request, put it first.
- verification-before-completion: The agent runs the checks and reads their output before it says the work is done (...)
Loadken: installed skills that fit this project and request.
- nestjs-auth: JWT and session auth for NestJS (...)
- api-security: Checklist for securing REST APIs (...)
If any of them would help with this request, your first step is to ask the user which ones to use, ...
```

Your agent asks you which ones to use in one question, then reads only those. The exact text is in [What your agent receives](https://dmrstudio.gitbook.io/loadken/docs/reference/what-your-agent-receives).

## How it works

1. **Reads your project.** Frameworks, libraries and the versions you have installed, from `package.json` and your lockfile. Monorepos and other languages in the repository included.
2. **Reads your prompt.** Twelve kinds of task, in English and Spanish, and the part of the app where it happens.
3. **Picks the skills that fit.** Skills made for an alternative to your stack (Vitest in a Jest project) are left out. The best skill for each task goes first.
4. **Finds new ones when none fits.** Your agent searches [skills.sh](https://skills.sh), without the skills a security audit rates as high or critical risk.
5. **You choose.** Nothing is installed without asking.

All of it runs on your computer in a few milliseconds, with rules, not a model: the same prompt in the same project always gets the same suggestions. More in [Choosing skills](https://dmrstudio.gitbook.io/loadken/docs/how-it-works/choosing-skills).

## Essential skills

A short list of skills that help in any project. Loadken offers the ones you choose in every request, before the suggestions for the task.

| Skill                            | What it does                                                                      | Source                                                              | License     |
| -------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------- |
| `prompt-enhancer`                | Rewrites a prompt the way an expert would ask it, without changing what you asked | [sammcj/agentic-coding](https://github.com/sammcj/agentic-coding)   | Apache-2.0  |
| `verification-before-completion` | The agent runs the checks and reads their output before it says the work is done  | [obra/superpowers](https://github.com/obra/superpowers)             | MIT         |
| `caveman`                        | The agent answers in short, plain sentences and keeps every technical detail      | [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman)   | Apache-2.0  |
| `graphify`                       | Turns your code and docs into a knowledge graph the agent can query               | [Graphify-Labs/graphify](https://github.com/Graphify-Labs/graphify) | Apache-2.0  |
| `muscle-memory`                  | The agent becomes a mentor: you write the code, it reviews it and gives hints     | [alektrich/skills](https://github.com/alektrich/skills)             | None stated |

Each one was read in full, scripts included, and checked against the security audits on skills.sh. See [Essential skills](https://dmrstudio.gitbook.io/loadken/docs/guides/essential-skills).

## Agents

| Agent       | Status                                        |
| ----------- | --------------------------------------------- |
| Claude Code | Works                                         |
| Codex       | Set up from its documentation, not tested yet |
| Antigravity | Set up from its documentation, not tested yet |

Loadken adds a `UserPromptSubmit` hook and a `SessionStart` hook to `.claude/settings.local.json` or `.codex/hooks.json`. In Antigravity (the app, the IDE and `agy`) it adds a `loadken` hook with `SessionStart` and `PreInvocation` to `.agents/hooks.json`. It leaves the rest of each file as it was. Cursor and other MCP clients are on the [Roadmap](https://dmrstudio.gitbook.io/loadken/docs/changelog/roadmap).

## Settings

All optional. Change them with `npx loadken@alpha`, or edit `loadken.json` in the project. For all your projects, use `~/.loadken.json`.

```json
{
  "ask": true,
  "sources": ["project", "computer", "skills.sh"],
  "always": ["seo-audit"],
  "essentials": ["prompt-enhancer", "verification-before-completion"]
}
```

| Field        | What it does                                                                                                                  |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `ask`        | Ask which suggested skills to use. With `false`, the agent chooses                                                            |
| `sources`    | Where suggestions come from: the repository, your computer, or skills.sh. With `["project"]`, a whole team gets the same ones |
| `always`     | Skills to use in every request, without asking: their instructions open each session                                          |
| `essentials` | Essential skills to offer before the suggestions                                                                              |

Commit `loadken.json` to share it with your team. See [Configuration](https://dmrstudio.gitbook.io/loadken/docs/reference/configuration).

## How well it works

Measured on 16 sample projects with 65 real skills from skills.sh, against a plain keyword search over the same skills. The unseen prompts are never used to tune Loadken.

|                                             | Keyword search | Loadken, unseen prompts |
| ------------------------------------------- | -------------- | ----------------------- |
| Skills the task needed that are in the list | 37.6%          | **96.9%**               |
| A needed skill in the top 3                 | 35.4%          | **87.5%**               |
| Suggested skills that weren't needed        | 43.8%          | 35.1%                   |

About a third of the suggestions still aren't needed: making the list shorter is next. Every number, and how it is measured: [Choosing skills](https://dmrstudio.gitbook.io/loadken/docs/how-it-works/choosing-skills#how-well-it-works).

## Privacy

Your prompts stay on your computer. While you work, Loadken only goes online when your agent looks for new skills: the two to four search words it writes go to skills.sh, and the names of the skills found go to its audit service. Remove `skills.sh` from your sources to send nothing. Setup downloads the essential skills you choose from GitHub. See [Privacy and security](https://dmrstudio.gitbook.io/loadken/docs/how-it-works/privacy-and-security).

## Development

<details>
<summary>Work on Loadken itself</summary>

It needs Node 22+, pnpm and Bun.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build      # bundles the CLI into packages/cli/dist/main.js
bun run eval    # measures how well skills are chosen
```

| Package                                    | What it holds                                            |
| ------------------------------------------ | -------------------------------------------------------- |
| [`packages/cli`](packages/cli)             | The `loadken` CLI and the hook, published to npm         |
| [`packages/core`](packages/core)           | Reading the project, classifying the prompt, ranking     |
| [`packages/providers`](packages/providers) | Where skills come from: installed ones and skills.sh     |
| [`packages/taxonomy`](packages/taxonomy)   | Tasks, technologies and synonyms, in English and Spanish |
| [`eval`](eval)                             | Sample projects, prompts and the scoring                 |

User documentation lives in [GitBook](https://dmrstudio.gitbook.io/loadken/docs), not in this repository.

</details>

## License

[FSL-1.1-MIT](LICENSE): free to use, also at work, but not to sell a competing product. Each version becomes MIT two years after its release.

<div align="center">
<sub>Made by Systemm32 at <a href="https://dmrstudio.dev">dmrstudio.dev</a> · <a href="https://loadken.dmrstudio.dev">Website</a> · <a href="https://dmrstudio.gitbook.io/loadken/docs">Docs</a> · <a href="https://github.com/System32-0101/loadken/issues">Issues</a></sub>
</div>
