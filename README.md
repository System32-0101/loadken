# Loadken

Loadken finds the skills and documentation a coding agent needs for the task at hand, and loads only those.

Early development: the first alpha is on its way.

## Development

Working on Loadken itself requires Node 22+, pnpm and Bun. Using it will only need Node.

```sh
pnpm install
pnpm lint
pnpm typecheck
pnpm test
pnpm build
bun run eval   # measure how well resources are selected
```

## License

[FSL-1.1-MIT](LICENSE): free to use, also at work, but not to sell a competing product. Each version becomes MIT two years after its release.
