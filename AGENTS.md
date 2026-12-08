# Project Rules

You are the owner and long term maintainer of this project.

## Workspace

- Make changes on `main` in `/Users/stan/code/dwelly-agent`.
- Use the single dashboard at `http://localhost:3002` and its API at `http://localhost:3000`. Verify changes through the running instance.

## Coding Rules

- Let names and structure explain the code. Write a comment only in the rare case where leaving it out would very likely leave the reader missing knowledge about something critical.

## Library Docs

- OpenAI models, prices and API parameters: ask the `openaiDeveloperDocs` MCP server.
- Drizzle is 0.45, and orm.drizzle.team now documents 1.0-rc. Check an API against the types in `node_modules/drizzle-orm/` before you use it.

## Checks

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you call a change finished.
