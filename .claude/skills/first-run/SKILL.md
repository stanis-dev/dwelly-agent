---
name: first-run
description: How to take the agent through its first events in a live world session and check what the code guessed about the world's API. Load it before the first `pnpm intake` on a new world or token, and when a live event or world response looks different from what the code expects.
---

# The first run against the live world

The code follows the world's spec at `/openapi.json`, plus guesses where the spec leaves a shape open: the spec types `payload` as any object and `actor.role` as any string. The fake world, the stories and every eval scenario share those guesses, so a green suite says nothing about them. Several wrong guesses still end the turn `handled`, and intake polls on. The world keeps every write. It has no undo and no endpoint that reads cases, orders or messages back. Check each guess against the real world the first time it comes up, before the agent writes on top of it.

## Read the world before the agent acts

The world never rate-limits reads, and intake keeps its own cursor in SQLite, so reading the feed leaves intake where it was:

```sh
W=${WORLD_BASE_URL:-https://167.172.96.156.sslip.io}
curl -s -H "authorization: Bearer $WORLD_TOKEN" "$W/events?limit=500" | jq
```

- `/openapi.json`: compare it with `src/world/schemas.ts`, since the world may have changed it after the schemas were written.
- `/events?limit=500`: every event the session holds so far. Look at the payload keys, the roles, the event types, and `actor` on system events.
- `/events?limit=1`: intake polls one event at a time and passes `next_cursor` back as `after`. When `next_cursor` lies past that event's `cursor`, intake skips events.
- `/contractors`: the trade names and the ids. `listContractors` keeps only the contractors whose trade equals the asked word after trimming and lowercasing, and the agent asks for words like `plumber`.
- `/history/cases`: the eval scenarios come from `src/evals/archive.json`. When the live archive differs, the scenarios test another archive.

## What the code guessed

1. Message text sits in `payload.body` (`guessedPayloadTextKey` in `src/world/schemas.ts`). When it sits elsewhere, the agent reads the whole payload as JSON, and the stored messages and the Events page show JSON.
2. An accept or decline names its order in `payload.work_order_id` (`guessedPayloadOrderKey`). When it does not, the order stays `pending` in SQLite and the case stays `open`. After a decline, `createWorkOrder` still sees a live order and refuses to raise a new one.
3. Roles read `tenant`, `landlord` and `contractor`. The refusals in `update-case.ts` and `update-work-order.ts` compare them as strings. Any other spelling refuses every landlord approval and every case end.
4. A contractor's `actor.id` on events equals their id in `/contractors`. When the two differ, `updateWorkOrder` refuses the contractor's price and visit time, and `messageActor` refuses to write to them.
5. The landlord writes to the desk before the desk needs them. The agent learns a landlord's id only from a landlord's event. A quote that comes first leaves `messageActor` with nobody to ask for approval.
6. Quotes, visit offers, booked times, work done and the landlord's yes all arrive as `message.received` text. Intake records any other event type as `unsupported`, and the agent never sees it. The spec hints at more: `PATCH /cases` says "the world sees the update in your events feed", and a contractor "confirms a visit from their side".
7. The desk alone changes cases and orders. When the world closes a case or moves a slot itself, the session file drifts from the world.
8. `occurred_at` is simulation time. The agent turns "tomorrow" into a date from it. When it is wall-clock time and the simulation runs faster, the agent writes wrong dates on orders and in messages. Compare `occurred_at` with `sim_ms` across a few events.
9. The world's responses parse with the schemas in `schemas.ts`. When one fails, the write has landed but the tool errors, and intake stops on a `started` event. On a `400`, `WorldError` keeps `error` and `hint` and drops the spec's `details`.
10. A landlord approves each quote. The spec says "a landlord may cap what can be spent without asking", and the prompt always asks. `case-05-capped` fails on this every run.

Something missing from this list can break too. Treat it the same way.

## The first turns

Run `pnpm intake --once` and read each turn before you run the next, until each event type and each role has come through once. After each turn, read the receipt that intake prints, the turn's trace on the [Events page](http://localhost:3002/events), and the session file that intake names at start: `world_events`, `cases`, `work_orders` and `messages`. Most of the guesses above fail without an error, so only these show them. The world keeps sending events while you read and fix, and intake takes them in order once it runs again.

## When a guess is wrong

- Fix the code where it holds the guess. Then make `src/world/story-world.ts`, `src/evals/fake-world-api.ts` and the scenarios produce the real shape, so that stories and evals test it. Load `agent-change` before you touch `src/agent/` or `src/evals/`.
- Once the live world confirms a key, drop `guessed` from its name.
- Leave each event the world has already seen as it is. A second run writes again, and each `POST /cases` opens a new case. The tool steps in the trace hold the world's answers. Bring the session file in line with them, and tell the user which rows you changed.
- Tell the user what the agent sent on the wrong guess. A tenant or landlord may need a follow-up message, and the user decides that.
- Correct the README wherever it states a guess that the run disproved.
