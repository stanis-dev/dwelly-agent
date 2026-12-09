---
name: agent-change
description: How to change the repair-desk agent in this repo and prove the change works. Covers its system prompt, its tools' descriptions and refusals, the message guard, the judge and the eval scenarios; how to read a turn's trace to find why the agent did what it did; and how to turn a failure seen in the live world or a story into a regression scenario. Load it before you edit anything in src/agent/ or src/evals/, any prompt in src/, or before you explain a turn from its trace.
---

# Changing the agent

## The parts

- `src/agent/system-prompt.ts`: the agent's instructions. Each turn stores the prompt's hash as `promptVersion`. The hash leaves the tool texts out, so compare those with git.
- `src/agent/tools/`: one tool per file, each with its description and a description on each input field. A tool that writes checks in code what only another person can settle. When the check fails, the tool skips the write and returns `instructions` that say why. Most tools do this in a `refusal` function, as `update-case.ts` does.
- `src/agent/agent.ts`: defines `escalate`, puts the tools together and runs the model at reasoning effort `medium`. The prompt is the JSON `{ cases, event }`. The turn stops after 8 steps or when the agent calls `escalate`.
- `src/agent/message-guard.ts`: screens each event before the agent runs. A flagged event ends the turn, and the agent never sees it.
- `src/agent/handle-event.ts`: one turn. It runs the guard, saves the incoming message, applies a contractor's accept or decline, runs the agent, then files the message under a case.
- `src/evals/scenarios.ts`: the scenarios, in groups `archive`, `counterexamples` and `guards`. `src/evals/judge.ts` judges free text. `src/evals/fake-world-api.ts` answers the agent's calls during an eval run, with three contractors of its own.
- `test/scripted-model.ts`: scripts the model's answers for code tests.

## Where a rule goes

Put each rule in the first place on this list that can hold it:

1. Code in a tool: who may change which field, prices, dates, lookups, anything code can decide. The tool refuses and returns `instructions`.
2. A tool's returned `instructions`, built from current state, for a step that follows only from that tool's result. `listContractors` returns the trades that exist when the asked trade finds nobody.
3. The tool's description says what the tool does and when to call it. Each field's description says what to pass and in what form.
4. The system prompt holds what the agent must decide across tools and events.

Each turn rebuilds the agent's context from `cases` and the event. A tool's return reaches only the later steps of the same turn. When the agent needs a fact on a later event, save the fact in state.

## Writing the prompt and tool texts

Picture a competent property manager who reads only the system prompt, the tool texts and the turn's JSON. Write what that person lacks, and leave out what they already know.

- Fix a failure in the definition the agent got wrong, inside the bullet that already covers the behaviour. Write a rule that holds for every tenant and every case, never one that names a scenario or quotes a message.
- Rewrite that bullet in place. Before you finish, read the whole section again and merge bullets that fire on the same trigger.
- Give each bullet one rule. When a clause carries a second rule, split it into its own bullet.
- Use one verb for one action everywhere. The prompt says "raise the order" for `createWorkOrder`, and every rule about that call says the same.
- Write the action you want. Write must, will or can, because the model reads should and may as optional.
- Keep an example only where the agent would act differently without it.
- Add capitals or emphasis only after a trace shows the rule failing without them. First look for the text that pulls against the rule.
- Keep all message style in `# Writing messages`.
- Add an input field only for a value that the records keep, as `rationale` lands on the case. To learn why the model acted, read the reasoning summary in the trace.
- Write as the current prompt reads: short plain sentences, concrete words, active voice.

## Reading a trace

Find the turn in one of three places:

- Live and story events: the [Events page](http://localhost:3002/events), or `GET http://localhost:3000/events`, then `GET /events/<session>/<nextCursor>`. That row's `trace` holds the turn.
- Eval runs: **Run history** on the Evals page, or `GET /evals/runs/<turnId>`.
- The SQLite files: `data/agent.db` holds eval runs, `data/live/` live sessions and `data/stories/` story runs. Open them read-only.

A turn holds `model`, `promptVersion`, `outcome`, `error` and `steps`. Each step has a `name`:

- `message-guard` is the guard's model call. Its input is the event alone.
- `agent` is one of the agent's model calls. It holds the messages sent as `input`, then `output.text`, `output.reasoning`, `output.toolCalls` and `finishReason`. `output.reasoning` is often empty: at `medium` about one call in nine returns a summary, and the summary is a few words long.
- A tool step is named after its tool and holds `input`, `output` and `error`. A refusal sits in `output` as `instructions`. It is not an error.

Live intake ends a turn at the first tool error, with outcome `error`. An eval run lets the agent go on past it. When intake stopped on a turn, README "When a turn stops" says how to go on.

To find why the agent did something:

1. Check that the turn ran what you think. Compare `model` and `promptVersion` with the current code. Look at the guard step: when the guard flagged the event, debug the guard, not the agent.
2. Walk back from the wrong result one step at a time: the tool step, then the `agent` call that chose it, then that call's input. Judge each step only by what the agent held at that moment. The earliest step that goes wrong on its own inputs is the cause. The later wrong steps follow from it.
3. When a call went wrong or never happened, read the tool's description, its field descriptions and any `instructions` it returned, beside the prompt.
4. Name the cause before you change anything:
   - no text covers the situation;
   - the text exists but was missing from that call, for example because a tool took another branch;
   - the text leaves the decision open;
   - the text never explains the idea it relies on;
   - another rule fit better. Name that rule.

   When a decision flips between runs, its idea usually sits in more than one bullet. Define it in one place.
5. Read the rest of the turn too. Look for:
   - a message that states a price, date or promise that no tool returned;
   - a message that says the desk did something that no call did;
   - a change that nobody was told about;
   - the same call twice with no new fact;
   - ids or field names inside a message;
   - a question that the event or `cases` already answers.

## The eval scenarios

A scenario starts as a draft in the `drafts` array of `src/evals/scenarios.ts`. A draft holds `id`, `group`, `case` (`null` outside the archive), `name`, `startingState`, `incoming` and `expectations`:

- `startingState` is a `State`: cases, each with its `classification`, `messages` and `workOrders`. Dates are `Date` objects. `ceilingLeakWith` shows a full case, and `received` and `sent` build messages.
- `incoming` is a message, `{ sender, body, sentAt }`, or a contractor's decision, `{ decision, contractor, workOrderId, sentAt }`. `eventFrom` turns it into the event.

Expectations come in three kinds:

- `expectCases(...)` lists the cases the state must hold after the turn, field by field. `workOrder` reads a case's newest order, and `lastMessage` its newest message. The number of cases must match.
- `expectCall(tool, { params, returns, calls })` checks the tool steps. `some` passes when one call matches `params` and `returns` and did not fail. `only` passes when no call has other `params`, and also when the tool was never called. `never` passes when no call matches `params`.
- `{ kind: "code", name, check }` runs `check` on the finished turn. Use it for what neither state nor calls show, such as `turn.outcome === "flagged"` for the guard.

`judged("...")` in place of a value sends that text to the judge. `writesTo(reader, criterion)` and `raisesNoOrder` wrap common checks.

Write expectations this way:

- Check state and calls in code. Use the judge only for free text.
- Prefer a state check to a `never` check. Forbid a call only when any call to that tool means failure.
- Pair `only` with a state check or a `some` check when the call must happen.
- Expect exact values. When nobody can know a value before the run, such as a new id, expect only that it is there.
- Write a judged criterion as the short fact the text must state. Leave the reason out of it. When the text must state several facts, say how many and name each. Put strictness in the judge's prompt.
- Expect only what the event and the thread before it support. The archive's manager knew things the agent never sees, such as phone calls.
- Write each incoming message in a tenant's own words, never in the prompt's words.
- Check against the policy in the prompt, not against what the agent did last time.
- Check the principle a failure broke, not the wording of the bad message. Keep every check the turn needs, not just the one for the failure.

Run scenarios from the Evals page at 1×, 5× or 10×, or with `curl -s -X POST http://localhost:3000/evals/<id>/run`, up to ten at a time. `GET /evals` lists the ids. Ten at a time, the whole suite runs in about a minute.

## Turning a failure into a check

1. Open the failed turn on the Events page. Its first `agent` step's input holds the JSON `{ cases, event }` that the agent read.
2. Add a draft with `group: "counterexamples"` to `drafts`. Copy those cases into `startingState`, with `turnId: "live"` and the dates as `Date` objects. For a contractor's accept or decline, set that order back to `pending` and its case back to `open`, because intake applied the decision before the agent read the cases. Write the sender, body and time as `incoming`.
3. When the failure involves a contractor, add that contractor from the live directory to `contractors` in `fake-world-api.ts`, beside the three already there. The fake world refuses orders and messages for any contractor missing from that list.
4. Write expectations for the principle the agent broke.
5. Run the scenario and read its trace. It must fail for the same cause as the live turn, not only with the same result.
6. Change the agent, as "Where a rule goes" says. Then pass the gate below.

To replay a run of events without the live world, write a story and run `pnpm stories <file>`. `examples/three-repairs.json` shows the format.

## Before you call an agent change done

- List every path the change can reach: both sides of each fork it touches, each tool's success and refusal, and the guard. Name the scenario that checks each one, and add a scenario where none does. For each fork in the prompt, such as holding the order back or raising it, keep a scenario on each side.
- Run each of those scenarios five times. Five passes in a row is a pass. Four of five is a failure to investigate. Only the user can waive this.
- After a change to the system prompt or a tool text, also run the whole suite once.
- Read each run's trace from start to end. A pass with wrong behaviour means the check is too loose, so tighten it. A fail over correct behaviour means the scenario or the judge is wrong. Prove that from the trace before you reword the criterion.
- Find out why a run failed before you run it again.
- A result holds only for the prompt, tools and model it ran with. After you change any of them, run again.
- Change the model or the reasoning effort on its own, apart from any prompt change.
- Rename and refactor after the gate passes, as a change of its own.
