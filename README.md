# dwelly-agent

The exercise leaves out handling a single incoming message that both updates an existing case and reports a separate repair that needs a new case.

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

## Run repair stories locally

Give the coding agent an ordered batch of messages and system events, or ask it to write one like [these three repair stories](examples/three-repairs.json). Each run starts with empty cases and a fresh SQLite file under `data/stories/`. The command starts a mock API on loopback, uses the configured model login, prints each intake receipt and exits when the feed is empty.

```sh
pnpm --dir "$PWD" stories "$PWD/examples/three-repairs.json"
pnpm --dir "$PWD" stories --viewer-db /absolute/path/to/agent.db < /absolute/path/to/batch.json
```

In the JSON file, `actors` maps stable IDs to names and roles. The default role is `tenant`. Put events in delivery order in the `events` array. Use `{"from":"ada","body":"The sink is leaking."}` for email. For a contractor decision or other system event, use e.g. `{"type":"work_order.declined","from":"c_A","payload":{"reason":"No appointments"}}` and declare `c_A` in `actors`. The mock preserves the payload and assigns IDs, cursors and timestamps. System events may omit the sender. Each world action gets a local mock response. Supply any subsequent replies in the batch.

The [Events dashboard](http://localhost:3002/events) discovers each story database automatically. Cases, messages, work orders and receipts stay in that database. The optional `--viewer-db` copies turn traces to the shared database. Events shows the original session event once.

## Events

Open [Events](http://localhost:3002/events) to inspect live and practice events. Choose **Handled**, **Escalated** or **Error**, search by sender, message or reason, or sort by event time and model cost. Events includes non-eval historical traces. Open **Run history** in [Evals](http://localhost:3002/evals) to find any saved evaluation trace, including older runs.

**Escalated** shows every guard block, unsupported event and agent escalation. Open an event to inspect its session, original payload, outcome, reason and recorded steps. Events reads `data/stories/` and `data/live/`. If intake uses `WORLD_STATE_DIR`, give the dashboard API that same setting.

- `unsupported` means intake received an unfamiliar event type. The item contains the original event.
- `flagged` means the guard blocked the event. Events shows the guard's category, reason and trace. Only the guard reads the event during processing. The repair agent's case and message history exclude it.
- `escalated` means the repair agent called `escalate` and explained what a person needs to check. The call ends the turn and blocks other tool calls in the same model reply. The turn records the decision as `escalated`. Routine questions the tenant can answer stay with the agent.

Events is a read-only view of what happened. An escalation records why intake or the agent set an event aside.

## Live intake

Run these commands in the project directory with Node 24, dependencies installed and the model login ready. Enter the interview token at the hidden zsh prompt. Each supported event can open a case, raise a work order or send a message.

```zsh
read -rs 'WORLD_TOKEN?Dwelly session token: '
export WORLD_TOKEN
pnpm --dir "$PWD" intake --once   # poll once and handle up to one event
pnpm --dir "$PWD" intake          # keep polling, Ctrl-C to finish the current turn
```

`WORLD_BASE_URL` defaults to `https://167.172.96.156.sslip.io`. Intake prints the SQLite path under `data/live/` (override the directory with `WORLD_STATE_DIR`). The API origin and bearer token select the file. Restart with the same settings to resume. After Dwelly resets the world, enter the new token to start with empty cases and a fresh cursor. Open the event on the running [Events dashboard](http://localhost:3002/events) to inspect its trace. Evals use their own fake world and need only the model login.

The first `GET /events?limit=1` omits `after`. Each later poll sends the returned `next_cursor`. Gaps are normal. Empty polls echo the cursor and the loop waits two seconds. The feed requires a bearer token. Its default page size is 100 and it accepts 1–500. [Dwelly OpenAPI](https://167.172.96.156.sslip.io/openapi.json)

Every event carries an ID, cursor, type, channel (`email` or `system`), actor (ID, role and name, or null), simulation time, timestamp and payload object. Opening a case notifies its landlord. Sending an actor a message triggers an asynchronous reply. Raising a work order returns a pending order, then the contractor's decision arrives in the feed. Case updates also appear there. [Dwelly OpenAPI](https://167.172.96.156.sslip.io/openapi.json)

The agent screens `message.received`, `work_order.accepted` and `work_order.declined` and receives the whole payload. A string at `payload.body` supplies the message text when present. Other shapes use JSON as text. Unknown types stay in SQLite for inspection. A repeated event ID skips the agent.

The archive has 15 closed cases with message bodies and no live envelopes. The OpenAPI leaves payload keys, case and order references, actor/channel combinations and the full set of event types unspecified. Intake passes work-order replies to the agent. Updating an existing order's local status still needs a reliable link to that order. The interviewer’s session link opens the detailed docs. [Archive](https://167.172.96.156.sslip.io/history.json) · [Session docs](https://167.172.96.156.sslip.io/docs)

### A stopped poll or turn

A failed GET or invalid page leaves the cursor in place. Correct the reported error and restart. Before a supported event can call a tool, intake saves it as `started`. A tool error, an unfinished turn or a crash leaves that event for review. Every case POST opens a new case and a lost response can hide a successful write. Stop any other intake process, check the trace and confirm the world's state with the interviewer. To continue past the event, run `pnpm --dir "$PWD" intake --skip N` with its printed `next_cursor`, then restart intake. Skipping preserves the event and sends no requests. An interrupted event can therefore receive no action or only part of its intended work.

Inspect the saved event, including unsupported payloads, with `sqlite3 /absolute/path/printed/by/intake.db 'select next_cursor, status, event from world_events order by next_cursor desc limit 1'`.

## Evals

`src/evals/archive.json` is Dwelly's archive of 15 closed cases, as `GET /history/cases` returns it. Each archive case is a group of eval scenarios, one per turn, in the order the messages came in. A turn starts from the case as the turn before left it and expects what the archive's manager did next. `firstTurns` in `src/evals/scenarios.ts` holds, for each case's first message, the urgency that the message alone supports and the one fact that decides it. Every archive case has its later turns. The archive never shows a contractor's yes or no to a work order, so two turns in `counterexamples` stand for `work_order.accepted` and `work_order.declined`, with a payload we guessed. The `counterexamples` group holds reports we wrote ourselves, which the urgency scale in `src/agent/tools/create-case.ts` never drew on.

The eval page runs each scenario 1, 5 or 10 times, ten runs at a time; "Run all", a case's play button and a scenario's "Run" all use that count. The figure beside "Run all" sums what the agent, the guard and the judge spent on that full run.

The agent's state is its cases, each with a `classification` (urgency and rationale), the `messages` filed under it (the tenant's and the agent's own) and its `workOrders`. `createWorkOrder` raises an order in the world and saves it under its case; a state expectation reads the newest one as `workOrder`. Each turn's prompt holds every case next to the new event, so the agent continues a case it already has. A message on a later turn lands under the case that a tool call in the turn names; a message the agent leaves unanswered lands under its sender's case when the sender has exactly one. A turn reads and writes one database: its trace and the agent's state. An eval run opens its own in-memory database, filled from the scenario's starting state, so runs never see each other's cases; the runner then copies the finished turn and its verdicts into `data/agent.db`.

The agent handles one event per turn, and each turn keeps every guard verdict, model call and tool call as a step: open [Events](http://localhost:3002/events) or choose **Open run trace** in Evals.
