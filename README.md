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

Delete `data/agent.db` to start the eval database fresh.

The model runs on the ChatGPT login that `codex login` saved in `~/.codex/auth.json` (see `src/harness/model.ts`).

## Live intake

```sh
export WORLD_TOKEN=...   # the Dwelly session token
pnpm intake --once       # poll once and handle up to one event
pnpm intake              # keep polling; Ctrl-C lets the current turn finish
```

Intake polls `GET /events` one event at a time on `WORLD_BASE_URL` (default `https://167.172.96.156.sslip.io`). It keeps cases, messages, work orders and one row per polled event in a SQLite file under `data/live/` (`WORLD_STATE_DIR` moves it). The origin and token pick the file, so a restart with the same token carries on from the saved cursor, and a new token after a world reset starts empty.

The agent gets `message.received`, `work_order.accepted` and `work_order.declined` with the whole payload. A string at `payload.body` becomes the message text; any other payload goes in as JSON. Intake saves an event of any other type as `unsupported` and does not pass it on. It skips an event ID it has already seen.

The agent does not yet handle one message that both adds to an existing case and reports a second repair.

The world answers 429 when writes come too fast. A 429 changed nothing in the world, so intake waits the seconds that `Retry-After` names, ten when it names none and sixty at most, and sends the same request again. It prints a line for each wait and gives up after six retries.

### When a turn stops

Intake marks an event `started` before the agent can call a tool. A tool error, a step limit or a crash leaves it `started`, and intake refuses to poll again. A lost response can hide a write the world already made, so read the trace on the Events page and check the world before you go on. Then run `pnpm intake --skip N` with the printed `next_cursor` and start intake again. Skipping keeps the event and sends nothing to the world.

## Repair stories

```sh
pnpm stories examples/three-repairs.json
pnpm stories < batch.json
```

A story is a batch of messages and system events, like [examples/three-repairs.json](examples/three-repairs.json). Each run feeds the batch through intake against a fake world, in a fresh SQLite file under `data/stories/`, and exits when the feed runs dry.

`actors` maps IDs to a name and a role (default `tenant`). Each entry in `events` is either an email, `{"from":"ada","body":"The sink is leaking."}`, or a system event, `{"type":"work_order.declined","from":"c_A","payload":{"reason":"No appointments"}}`. `from` must name an actor; a system event may leave it out. The fake world answers every action the agent takes, so put any later replies in the batch.

## Events

[Events](http://localhost:3002/events) lists every event from the files in `data/live/` and `data/stories/`, with the agent's steps for each. Give the API the same `WORLD_STATE_DIR` as intake. **Escalated** holds three kinds of event:

- Guard blocked: the guard flagged the event, and the agent never saw it.
- Agent escalated: the agent called `escalate` with what a person needs to check. That call cancels the other tool calls in the same reply. This is a deliberate scope limit: a person takes over the whole event, and no tool hands one task to a person while the agent still answers the tenant. The agent escalates only when an event could belong to more than one case, or names an order that no case holds.
- Unsupported: intake has no handler for the event's type.

## Evals

`src/evals/archive.json` is Dwelly's archive of 15 closed cases, as `GET /history/cases` returns it. Each archive case is a group of eval scenarios, one per turn, in the order the messages came in. A turn starts from the case as the turn before left it and expects what the archive's manager did next. `firstTurns` in `src/evals/scenarios.ts` holds, for each case's first message, the urgency that the message alone supports and the one fact that decides it. Every archive case but case-12 has its later turns; case-12's locksmith sits outside the directory, so no live feed would carry its messages. A later turn expects only what its event and the thread before it support: it starts with no visit time that no message agreed, and it resolves a case once the tenant confirms the repair, not on the contractor's report. The archive never shows a contractor's yes or no to a work order, so two turns in `counterexamples` stand for `work_order.accepted` and `work_order.declined`, with a payload we guessed. Before the agent runs, the intake marks the order that the payload's `work_order_id` names as accepted or declined, and moves an open case whose order is accepted to `in_progress`. The `counterexamples` group holds reports we wrote ourselves, which the urgency scale in `src/agent/tools/create-case.ts` never drew on.

The eval page runs each scenario 1, 5 or 10 times, ten runs at a time; "Run all", a case's play button and a scenario's "Run" all use that count. The figure beside "Run all" sums what the agent, the guard and the judge spent on that full run.

The agent's state is its cases, each with a `classification` (urgency and rationale), the `messages` filed under it (the tenant's and the agent's own) and its `workOrders`. `createWorkOrder` raises an order in the world and saves it under its case; `updateWorkOrder` writes an agreed visit time, a quoted price or the landlord's approval on it. `updateCase` raises a case's urgency, with the fact that decides it, or ends the case as resolved or closed. The tools refuse in code what only one person can settle, and tell the agent why: an order's price comes from its contractor, the price's approval from the landlord, a visit time from the tenant or the contractor, and a case's end from a tenant's message. `updateCase` refuses an urgency at or below the case's. `messageActor` refuses a second message to the same person in one turn, an actor the desk has never met, and a contractor who has not accepted an order on the case, unless that contractor sent the event. `listContractors` lists the highest rating first. A state expectation reads the newest order as `workOrder`. The fake world API starts each eval run holding the cases and orders of the scenario's starting state. Each turn's prompt holds every case next to the new event, so the agent continues a case it already has. A message on a later turn lands under the case that a tool call in the turn names; a message the agent leaves unanswered lands under its sender's case when the sender has exactly one. A turn reads and writes one database: its trace and the agent's state. An eval run opens its own in-memory database, filled from the scenario's starting state, so runs never see each other's cases; the runner then copies the finished turn and its verdicts into `data/agent.db`.

The agent handles one event per turn, and each turn keeps every guard verdict, model call and tool call as a step: open [Events](http://localhost:3002/events), or **Run history** on the Evals page for eval runs.

The agent's model runs at reasoning effort `medium` (`src/agent/agent.ts`). The API keeps the reasoning itself encrypted and returns a summary only on the calls where the model reasoned. Each model step keeps that summary and its count of reasoning tokens. The trace shows the summary as an Agent line ahead of the tools that call picked.

## Coding agents

Claude Code and Codex share one setup.

- `AGENTS.md` holds the project rules. `next dev` writes `web/AGENTS.md`, which sends agents to the Next.js docs in `web/node_modules/next/dist/docs/`.
- `.claude/skills/` holds the skills, and `.agents/skills` links to it for Codex.
    - `agent-change` is ours. It covers how to change the agent's prompt, tools, guard and evals, how to read a trace, and how to turn a failure into a scenario.
    - `ai-sdk` is copied from `node_modules/ai/skills/` at `ai` 7.0.179. It sends agents to the AI SDK docs in `node_modules/ai/docs/`. Copy it again after you upgrade `ai`.
    - `next-dev-loop` comes from vercel/next.js and `shadcn` from shadcn-ui/ui. `npx skills` installed both, and `skills-lock.json` pins them.
- `.mcp.json` and `.codex/config.toml` add two MCP servers. `openaiDeveloperDocs` answers on OpenAI models, prices and parameters. `agentation` passes on the notes you pin to dashboard elements with the Agentation toolbar, which `web/app/layout.tsx` shows in development.
- After every edit, `.claude/lint.sh` fixes, formats and lints the saved file and hands the errors it cannot fix back to the agent. `.claude/settings.json` and `.codex/hooks.json` run it.
- `lint-rules.mjs` adds oxlint rules for what agents kept writing: pass-through functions, optional parameters that every caller passes or none does, and one-line if blocks. Each error message says how to fix the code.
