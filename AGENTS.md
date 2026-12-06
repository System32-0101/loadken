# Loadken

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
