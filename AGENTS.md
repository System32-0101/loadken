# Loadken

## Code graph (graphify)

The repository has a code graph built by [graphify](https://github.com/Graphify-Labs/graphify): a local pass over the code, with no LLM and no tokens. Ask it before you search or read files to find where something lives:

| Command                                     | Answers                                |
| ------------------------------------------- | -------------------------------------- |
| `python -m graphify def <name>`             | Where it is defined, as `file:line`    |
| `python -m graphify callers <name>`         | Every call site into it                |
| `python -m graphify callees <name>`         | What it calls                          |
| `python -m graphify chain <from> <to>`      | The call path between two functions    |
| `python -m graphify importers <file>`       | The files that import it               |
| `python -m graphify tests <name>`           | The test files that exercise it        |
| `python -m graphify outline <file>`         | The file's symbols with line numbers   |

Prefer these exact lookups to `graphify query`, which returns many loosely related nodes. Read raw files only for the lines they point to, and put this rule in the prompt of every subagent that explores code.

After changing code, run `python -m graphify update .` (about 3 seconds). Git hooks do it after each commit, checkout, merge and rebase, once `python -m graphify hook install` has run on the computer. `graphify-out/` is local and stays out of git. Don't run the semantic pass (`/graphify` over documents): it costs tokens, and the docs live in GitBook.

On a new computer: `python -m pip install graphifyy`, then `npx skills add Graphify-Labs/graphify --skill graphify --yes`, `python -m graphify hook install` and `python -m graphify update .`. For Claude Code to check the graph before it searches, add graphify's hooks to your `.claude/settings.local.json` with `python -m graphify hook-guard search` (matcher `Bash|Grep`), `read` (matcher `Read|Glob`) and `compact` (SessionStart, matcher `compact`). Use `python -m`: pip may install `graphify` outside your path.

## Documentation lives in GitBook

User documentation, the changelog and the roadmap are published in GitBook, not in this repository: the `docs/` folder stays empty.

- Organization **DMRstudio**, site **loadken**, published at https://dmrstudio.gitbook.io/loadken/
- Two spaces, one per language: **English** (the default) and **Español** (at `/es`). Every change goes to both, in the same task: the Spanish pages mirror the English ones page by page.
- Edit them with the GitBook MCP server, always through a change request: `create_change_request`, `update_change_request_content`, then `submit_or_merge_change_request`.
- Write in the same plain style as the pages already there. In Spanish, follow the words of the website (`loadken-web/src/messages/es.ts`): "skill", "prompt", "alfa", "tu ordenador". Text that Loadken prints or sends to the agent stays in English in both languages.

When a change affects what users see (commands, settings, the text the hook adds, supported technologies, agents, error messages), update the matching GitBook pages in the same task:

| What changed                               | Page to update (English, and its Spanish twin)                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| A release                                  | **Changelog** / **Novedades**: add an `{% update date="YYYY-MM-DD" %}` entry at the top |
| Plans                                      | **Changelog › Roadmap** / **Novedades › Hoja de ruta**                                  |
| Install or setup                           | **Getting started › Install**                                                           |
| Project reading, ranking, skills.sh search | **How it works** pages                                                                  |
| CLI commands, options, exit codes, errors  | **Reference › CLI**                                                                     |
| `loadken.json` fields or sources           | **Reference › Configuration**                                                           |
| Text in `packages/cli/src/hook.ts`         | **Reference › What your agent receives** (copy it exactly)                              |
| `packages/taxonomy/src/technologies.ts`    | **Reference › Supported technologies**                                                  |
| Agent support                              | **Guides** and **Help Center › Common questions**                                       |
| A new known problem                        | **Help Center › Troubleshooting**                                                       |

Link between pages with `/pages/<pageId>` and keep the numbers (eval metrics, timings) in line with the latest `eval` run.
