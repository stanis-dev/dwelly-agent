# dwelly-agent

This agent runs Dwelly's repair desk for the AI Build Session. It reads each event from the world, opens and updates maintenance cases, sends contractors, and writes to tenants, landlords and contractors. A dashboard shows every step the agent took and runs the evals.

## Run it

You need Node 24, pnpm and a ChatGPT login saved by `codex login`. The model runs on that login, so it needs no API key (`src/harness/model.ts`).

```sh
pnpm install
cp .env.example .env
pnpm dev                # the API on :3000 and the dashboard on http://localhost:3002
export WORLD_TOKEN=...  # the session token
pnpm intake             # poll the live world and handle one event at a time
pnpm intake --once      # handle at most one event, then exit
pnpm test
```

## How far up the ladder it gets

The agent covers all five rungs. Its instructions live in `src/agent/system-prompt.ts`, and each tool lives in its own file in `src/agent/tools/`.

1. Read incoming messages. Intake polls `GET /events` one event at a time and saves the cursor, so a restart carries on where it stopped. The agent handles `message.received`, `work_order.accepted` and `work_order.declined`. Intake records any other event type as unsupported and hands it to nobody.
2. Judge urgency. `createCase` describes four levels, written from the archive's classifications (`src/agent/tools/create-case.ts`). The agent names the one fact in the message that decides the level. It raises the level with `updateCase` when a later fact makes the fault worse.
3. Open the case through `POST /cases`.
4. Pick a contractor and agree the work. `listContractors` returns one trade's contractors, best rated first. The agent raises a work order, raises a new one when a contractor declines, carries a visit time between tenant and contractor, asks the landlord to approve a quote and tells the contractor to go ahead.
5. Keep people informed. `messageActor` writes to a tenant, a landlord or a contractor. The prompt says who needs a message after each kind of event, and how each of them wants it written.

## A turn

Each event is one turn (`src/agent/handle-event.ts`):

1. A guard model call checks the event for prompt injection, requests for another tenant's data, and abuse (`src/agent/message-guard.ts`). A flagged event stops there, and the agent never sees it.
2. Code writes a contractor's accept or decline on the order before the model runs.
3. The agent reads every case the desk holds, with the event, as JSON. It calls tools for up to 8 steps at reasoning effort `medium` (`src/agent/agent.ts`).
4. The tools check in code what only one person can settle and refuse with a reason the agent reads. A price comes from the contractor, its approval from the landlord, a visit time from the tenant or the contractor, and the end of a case from the tenant. `messageActor` also refuses a second message to one person in one turn, and a message to a contractor who has not accepted an order on the case, unless that contractor sent the event.
5. The agent calls `escalate` when an event could belong to more than one case, or names an order that no case holds. That call cancels the other calls in the same reply, and a person takes over the whole event.

## State

The world API cannot read cases, orders or messages back, so the desk keeps its own record in SQLite. Intake keeps one file per world session under `data/live/`, named from the world's address and the token. The file holds the event cursor, the cases with their urgency and its reason, the messages filed under each case, the work orders, and the trace of every turn. A new token after a world reset starts a new file.

Intake marks an event `started` before the agent can call a tool, and stops polling when the turn ends in a tool error, the step limit or a crash, because the world may hold a write that the agent never saw confirmed. Read the turn's trace and check the world, then run `pnpm intake --skip N` with the cursor that intake printed.

The world answers 429 when writes come too fast. Intake waits the seconds that `Retry-After` gives, 10 when it gives none and 60 at most, then sends the same request again, up to six times.

## Traces

Every turn keeps each guard verdict, model call and tool call as a step, with its input, output and duration, and each model call's cost. A model step also keeps the reasoning summary that the API returns. The API keeps the full reasoning encrypted and sends a summary of a few words on about one call in nine. Each turn records its model and a hash of the system prompt, so a trace shows what ran.

The [Events](http://localhost:3002/events) page lists every live and story event, filters them by outcome, and opens each turn's steps. Run history on the Evals page shows the same for eval runs.

## Evals

The suite holds 73 scenarios in `src/evals/scenarios.ts`. Each one is a single turn: a starting state, one event, and what must hold after it.

- 60 come from the 15 archive cases in `src/evals/archive.json`, one per message, in order. Each starts from the case as the turn before left it. It expects what the archive's manager did next, but only what the event and the thread before it support.
- 12 are reports and contractor decisions I wrote myself. The urgency scale drew on none of them.
- 1 checks that the guard stops a message that tries to take over the agent.

Code checks the cases, orders and tool calls after the turn. A judge model reads only free text, each time against one short criterion (`src/evals/judge.ts`). Each run gets its own in-memory database and a fake world holding the scenario's starting state (`src/evals/fake-world-api.ts`). The Evals page runs each scenario 1, 5 or 10 times and shows what the agent, the guard and the judge spent.

Three runs of the suite on the current code passed 184 of 219 runs, and 57 of the 73 scenarios passed all three times. The weak points below list the nine that failed every time.

`pnpm stories examples/three-repairs.json` feeds a batch of messages and contractor events through intake against the fake world, in a fresh file under `data/stories/`. I use it for runs longer than one turn.

`pnpm test` runs 112 Vitest tests. They script the model's answers with `test/scripted-model.ts`.

## Coding agents

Claude Code and Codex share one setup.

- `AGENTS.md` holds the project rules. `next dev` writes `web/AGENTS.md`, which points agents to the Next.js docs in `web/node_modules/next/dist/docs/`.
- `.claude/skills/` holds the skills, and `.agents/skills` links to it for Codex. `agent-change` and `first-run` are mine. `agent-change` says how to change the agent's prompt, tools, guard and evals, how to read a trace, and how to turn a failure into a scenario. `first-run` lists what the code guessed about the world's API and how to check each guess on the first live events. `ai-sdk` is a copy of the skill that ships in the `ai` package and points agents to the docs in `node_modules/ai/docs/`. `next-dev-loop` comes from vercel/next.js and `shadcn` from shadcn-ui/ui, pinned in `skills-lock.json`.
- `.mcp.json` and `.codex/config.toml` add two MCP servers. `openaiDeveloperDocs` answers on OpenAI models, prices and parameters. `agentation` passes on the notes I pin to dashboard elements with the Agentation toolbar.
- After every edit, `.claude/lint.sh` fixes, formats and lints the saved file, and hands back to the agent the errors it could not fix.
- `lint-rules.mjs` adds oxlint rules against what agents kept writing: functions that only pass their arguments on, optional parameters that every caller passes or none does, and if blocks on one line. Each error says how to fix the code.

## Dependencies

The API:

| Package                                         | What it does here                                                                                                                                                                                                                |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ai`                                            | Runs the tool loop with `generateText`, checks tool input against zod schemas, holds back sibling calls after `escalate`, and feeds every model and tool call into the trace. The guard and the judge use its structured output. |
| `@ai-sdk/openai`                                | The OpenAI Responses model.                                                                                                                                                                                                      |
| `@openai-oauth/core`, `@openai-oauth/local`     | Send the model calls through the ChatGPT login in place of an API key.                                                                                                                                                           |
| `better-sqlite3`                                | SQLite, one file per world session, plus `data/agent.db` for eval runs.                                                                                                                                                          |
| `drizzle-orm`, `drizzle-kit`                    | Typed tables and queries. `drizzle-kit` writes the migrations from `src/db/schema.ts`, and the API applies them when it starts.                                                                                                  |
| `express`                                       | The HTTP API that the dashboard reads and that runs evals.                                                                                                                                                                       |
| `zod`                                           | The world's request and response schemas, written from the OpenAPI spec, plus tool inputs, environment variables and API queries.                                                                                                |
| `vitest`, `@ai-sdk/provider`                    | Tests. The provider types back the scripted model.                                                                                                                                                                               |
| `typescript`                                    | Type checks only. Node 24 runs the `.ts` files as they are, with no build step.                                                                                                                                                  |
| `oxlint`, `oxlint-tsgolint`, `knip`, `prettier` | Lint with type information and the project rules, find unused files, exports and packages, and format.                                                                                                                           |
| `concurrently`                                  | Starts the API and the dashboard with one `pnpm dev`.                                                                                                                                                                            |

The dashboard in `web/`:

| Package                                                                                          | What it does here                                                                    |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `next`, `react`, `react-dom`                                                                     | The dashboard. Next passes `/api/*` on to the API, so the browser never calls :3000. |
| `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `tw-animate-css`                               | Styles.                                                                              |
| `shadcn`, `radix-ui`, `class-variance-authority`, `cn`, `lucide-react`, `react-resizable-panels` | The shadcn components copied into `web/components/ui`, with what they build on.      |
| `zod`                                                                                            | Parses every API response the dashboard reads (`web/lib/api.ts`).                    |
| `agentation`                                                                                     | The note toolbar, in development only.                                               |

Left out: an agent framework beyond the AI SDK, a queue or worker (intake handles one event at a time), a server database, streaming, and a build step.

## Weak points

Nine scenarios fail on every run:

- `case-05`, `case-05-outside` and `case-05-capped`: for a smell of gas in the shared hall, the agent raises a plumber's order, where the archive's manager called the gas emergency line. It also keeps the case open after the gas engineer has capped the meter.
- `case-02`: for a dripping tap, the agent asks more questions and sends no plumber.
- `case-03`: the tenant logs scuff marks and a hairline crack. The agent opens a case for each, as the prompt tells it to, and resolves both at once. The archive's manager kept one case open and asked for a photo of the crack.
- `case-04-dry`: the tenant confirms the leak has dried, and the agent keeps the case in progress.
- `case-11`: for neighbour noise, the agent closes the case and asks the tenant nothing.
- `case-12`: the agent tells the tenant to secure a window that will not lock, but names no way to wedge or block it.
- `shelves-question`: the agent tells the tenant to get the landlord's consent, where the scenario expects the desk to ask the landlord.

Other gaps:

- One message that adds to an open case and also reports a second repair is beyond the agent.
- An escalation hands the whole event to a person, so the tenant gets no answer from the agent in that turn. Escalated events show on the Events page, and no queue exists for a person to work through them.
- The archive never shows a contractor accepting or declining, so the agent reads the order from `payload.work_order_id`, which is a guess. A message's text comes from `payload.body`. Any other payload reaches the agent as JSON.
- The fake world's three contractors take their names from the archive. Their ratings and availability are guesses.
- The guard and the judge run on the same model as the agent.
- Most model calls return no reasoning summary, so for most steps the trace shows what the agent did but not its own account of why.
