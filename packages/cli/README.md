# Loadken

The right skill for every prompt.

Skills teach coding agents how to do a task well, but you have to know which ones exist and remember to ask for them. Loadken does that for you: write a normal prompt, and your agent offers the skills that fit your project before it starts.

> Alpha: expect rough edges.

## Install

Run this in your project. It needs Node 22 or later.

```sh
npx loadken@alpha
```

Choose the agents you use, open a new session and write any prompt.

| Agent       | Status                                        |
| ----------- | --------------------------------------------- |
| Claude Code | Works                                         |
| Codex       | Set up from its documentation, not tested yet |

Run the same command again to see how Loadken is set up in the project, change its agents and settings, or turn it off. To update Loadken, run it and confirm your agents again.

## How it works

1. Loadken reads your project: its frameworks, libraries and versions.
2. It picks the installed skills that fit the project and your prompt.
3. If none covers the task, your agent looks for one on [skills.sh](https://skills.sh). Skills that a security audit rates as high risk are left out.
4. You choose. Nothing is installed without asking.

## Settings

All optional. Change them with `npx loadken@alpha`, or edit `loadken.json` in the project. For all your projects, use `.loadken.json` in your home folder:

```json
{
  "ask": true,
  "sources": ["project", "computer", "skills.sh"],
  "always": ["seo-audit"]
}
```

- `ask`: ask which skills to use. With `false`, the agent chooses.
- `sources`: where suggestions come from. `project` is the skills in the repository, `computer` the ones you installed for all your projects, and `skills.sh` the ones you could install. With `["project"]`, a whole team gets the same suggestions.
- `always`: skills to use in every request, without asking, wherever they are installed.

## Privacy

Loadken reads your prompts on your computer and doesn't send them anywhere. When your agent looks for new skills, the search words it writes go to skills.sh, and the names of the skills found go to its audit service.

## License

[FSL-1.1-MIT](LICENSE): free to use, also at work, but not to sell a competing product. Each version becomes MIT two years after its release.

Made by Systemm32 at [dmrstudio.dev](https://dmrstudio.dev).
