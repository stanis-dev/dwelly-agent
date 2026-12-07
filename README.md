# dwelly-agent

Two apps in one pnpm workspace:

- `src/`: Express API on :3000. Node 24 runs the `.ts` files directly, no build step. SQLite in `data/agent.db`.
- `web/`: Next.js UI on :3002. It passes `/api/*` on to the API, so the browser never calls :3000 itself.

```sh
pnpm install
cp .env.example .env
pnpm dev          # API and UI together; open http://localhost:3002
pnpm dev:api      # API only, http://localhost:3000/health
pnpm dev:web      # UI only
pnpm test
pnpm typecheck    # API and UI
pnpm lint         # oxlint, then knip for unused files, exports and packages
pnpm format       # Prettier
pnpm db:generate  # after editing src/db/schema.ts; the API applies new migrations when it starts
```

Delete `data/agent.db` to start the database fresh.

The model runs on the ChatGPT login that `codex login` saved in `~/.codex/auth.json` (see `src/harness/model.ts`).

`src/evals/archive.json` is Dwelly's archive of 15 closed cases, as `GET /history/cases` returns it. Each archive case is a group of eval scenarios, one per turn, in the order the messages came in. A turn starts from the case as the turn before left it and expects what the archive's manager did next. `firstTurns` in `src/evals/scenarios.ts` holds, for each case's first message, the urgency that the message alone supports and the one fact that decides it. Only case-01 has its later turns so far. The `counterexamples` group holds reports we wrote ourselves, which the urgency scale in `src/agent/tools/create-case.ts` never drew on.

The eval page runs each scenario 1, 5 or 10 times, ten runs at a time; "Run all", a case's play button and a scenario's "Run" all use that count. The figure beside "Run all" sums what the agent, the guard and the judge spent on that full run.

The agent's state is its cases, each with a `classification` (urgency and rationale), the `messages` filed under it (the tenant's and the agent's own) and its `workOrders`. No tool writes a work order yet; eval starting states hold them, and a state expectation reads the newest one as `workOrder`. An eval run keeps that state in its own in-memory database, filled from the scenario's starting state, so runs never see each other's cases. The turn's trace still goes to `data/agent.db`.

The agent handles one event per turn, and each turn keeps every guard verdict, model call and tool call as a step: open http://localhost:3002/turns, or "open turn" under an eval run.
