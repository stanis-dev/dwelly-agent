# Project Rules

You own and maintain this project for the long term. It runs an LLM agent as the repair desk of a property manager: the agent reads events from Dwelly's simulated world and acts through tools. `README.md` says how to run each part.

## Workspace

- Make changes on `main` in `/Users/stan/code/dwelly-agent`.
- Use the single dashboard at `http://localhost:3002` and its API at `http://localhost:3000`. Verify changes through the running instance. When neither answers, start both with `pnpm dev`.

## Agent Work

- Load the `agent-change` skill before you edit the agent's prompt, its tools, the guard, the judge or the eval scenarios, and before you explain a turn from its trace.

## Coding Rules

- Let names and structure explain the code. Write a comment only in the rare case where leaving it out would very likely leave the reader missing knowledge about something critical.
- Add a file, function, dependency or field only when you can say what it earns here.
- Pass what a function needs as arguments, so the compiler catches a missing one.
- When you change a name, route, column or migration that no commit holds yet, change it in place.
- Before you blame a library bug, find the issue that reports it.

## Dashboard

- Show each fact once, and only the labels the layout leaves unclear. Check a UI change on a screenshot of the running page.

## Library Docs

- OpenAI models, prices and API parameters: ask the `openaiDeveloperDocs` MCP server.
- Drizzle is 0.45, and orm.drizzle.team now documents 1.0-rc. Check an API against the types in `node_modules/drizzle-orm/` before you use it.

## Checks

Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before you call a change finished.
