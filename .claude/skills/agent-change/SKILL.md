---
name: agent-change
description: How to change the repair-desk agent in this repo and prove the change works. Covers its system prompt, its tools' descriptions and refusals, the message guard, the judge and the eval scenarios; how to read a turn's trace to find why the agent did what it did; and how to turn a failure seen in the live world or a story into a regression scenario. Load it before you edit anything in src/agent/ or src/evals/, any prompt in src/, or before you explain a turn from its trace.
---

# Changing the agent

## Where a rule goes

A rule can live in four places. Code is the most reliable and the prompt the most general, so weigh each rule against what each place does well:

1. Code in a tool: a fact or permission that code can settle for every case, such as who may change which field, prices, dates and lookups. Judgement about the tenant's situation stays with the model. The tool skips the write and returns `instructions` that say why, in its result rather than as an error. The `refusal` in `update-case.ts` shows how.
2. A tool's returned `instructions`, built from current state, for a step that follows only from that tool's result. `listContractors` returns the trades that exist when the asked trade finds nobody.
3. The tool's description says what the tool does and when to call it. Each field's description says what to pass and in what form.
4. The system prompt holds what the agent must decide across tools and events.

Each turn rebuilds the agent's context from `cases` and the event. A tool's return reaches only the later steps of the same turn. When the agent needs a fact on a later event, save the fact in state.

## Writing the prompt and tool texts

Picture a competent property manager who reads only the system prompt, the tool texts and the turn's JSON. Write what that person lacks, and leave out what they already know.

- Fix a failure by rewriting, in place, the bullet that already covers the behaviour, so it defines what the agent got wrong. Write a rule that holds for every tenant and every case, never one that names a scenario or quotes a message. Before you finish, read the whole section again and merge bullets that fire on the same trigger.
- Give each bullet one rule. When a clause carries a second rule, split it into its own bullet.
- Use one verb for one action everywhere. The prompt says "raise the order" for `createWorkOrder`, and every rule about that call says the same.
- Write the action you want. Write must, will or can, because the model reads should and may as optional.
- Keep an example only where the agent would act differently without it.
- Add capitals or emphasis only after a trace shows the rule failing without them. First look for the text that pulls against the rule.
- Keep all message style in `# Writing messages`.
- Add an input field only for a value that the records keep, as `rationale` lands on the case.
- Write as the current prompt reads: short plain sentences, concrete words, active voice.

## Reading a trace

Live and story turns open from the [Events page](http://localhost:3002/events), eval runs from Run history on the Evals page. The SQLite files sit in `data/`. Open them read-only.

- `output.reasoning` on an `agent` step is often empty: at `medium` about one call in nine returns a summary, and the summary is a few words long.
- Live intake ends a turn at the first tool error. An eval run lets the agent go on past it, so a replay can go further than the live turn did.

To find why the agent did something:

1. Check that the turn ran what you think. Compare `model` and `promptVersion` with the current code. `promptVersion` hashes the system prompt alone, so compare tool texts with git. Look at the guard step: when the guard flagged the event, debug the guard, not the agent.
2. Walk back from the wrong result one step at a time: the tool step, then the `agent` call that chose it, then that call's input. Judge each step only by what the agent held at that moment. The earliest step that goes wrong on its own inputs is usually the cause, and the later wrong steps follow from it.
3. When a call went wrong or never happened, read the tool's description, its field descriptions and any `instructions` it returned, beside the prompt.
4. Name the cause before you change anything. When the text is at fault, the cause is usually one of these:
   - no text covers the situation;
   - the text exists but was missing from that call, for example because a tool took another branch;
   - the text leaves the decision open;
   - the text never explains the idea it relies on;
   - another rule fit better. Name that rule.

   The cause can also sit outside the text: in tool code, the fake world, the scenario, the judge, the event's data, or the model itself. Say so when it does, and say when you cannot tell.

   When a decision flips between runs, its idea usually sits in more than one bullet. Define it in one place.
5. Read the rest of the turn too. Look for:
   - a message that states a price, date or promise that no tool returned;
   - a message that says the desk did something that no call did;
   - a change that nobody was told about;
   - the same call twice with no new fact;
   - ids or field names inside a message;
   - a question that the event or `cases` already answers.

## The eval scenarios

Scenarios live in the `drafts` array of `src/evals/scenarios.ts`. Read the helpers there before you write one. Two of them catch people out:

- `expectCases` fails when the state holds a different number of cases than it lists.
- An `only` call check also passes when the tool was never called. When the call must happen, pair it with a state check or a `some` check.

Write expectations this way:

- Check state and calls in code, and use a `code` check for what neither shows, such as `turn.outcome`. Use the judge only for free text.
- Prefer a state check to a `never` check. Forbid a call only when any call to that tool means failure.
- Expect exact values. When nobody can know a value before the run, such as a new id, expect only that it is there.
- Write a judged criterion as the short fact the text must state. Leave the reason out of it. When the text must state several facts, say how many and name each. Put strictness in the judge's prompt.
- Expect only what the event and the thread before it support. The archive's manager knew things the agent never sees, such as phone calls.
- Write each incoming message in a tenant's own words, never in the prompt's words.
- Check against what the desk must do, not against what the agent did last time. When the prompt and the archive disagree on that, tell the user rather than match the check to either.
- Check the principle a failure broke, not the wording of the bad message. Keep every check the turn needs, not just the one for the failure.

Run scenarios from the Evals page or with `POST /evals/<id>/run`, up to ten at a time.

## Turning a failure into a check

1. Open the failed turn on the Events page. Its first `agent` step's input holds the JSON `{ cases, event }` that the agent read.
2. Add a draft with `group: "counterexamples"`, with those cases as its `startingState` and expectations written as the section above says. For a contractor's accept or decline, set that order back to `pending` and its case back to `open`, because intake applied the decision before the agent read the cases.
3. When the failure involves a contractor, add that contractor from the live directory to `contractors` in `fake-world-api.ts`, beside the three already there. The fake world refuses orders and messages for any contractor missing from that list.
4. Run the scenario and read its trace. Check whether it fails for the same cause as the live turn, not only with the same result. When it passes, or fails for another cause, the replay differs from the live turn. Find out how, and tell the user, before you change the scenario to make it fail.
5. Fix the cause where it sits, as "Where a rule goes" says for the agent's own text and tools. Then pass the gate below.

To replay several events without the live world, run `pnpm stories` on a file like `examples/three-repairs.json`.

## Before you call an agent change done

- List every path the change can reach: both sides of each fork it touches, each tool's success and refusal, and the guard. Name the scenario that checks each one, and add a scenario where none does.
- Run each of those scenarios five times. Five passes in a row is a pass. Four of five is a failure: find out why before you run it again. Only the user can waive this.
- Read each run's trace from start to end. A pass with wrong behaviour means the check is too loose, so tighten it. A fail over correct behaviour means the scenario or the judge is wrong. Prove that from the trace before you reword the criterion.
- A result holds only for the prompt, tools and model it ran with. After a change to the system prompt or a tool text, also run the whole suite once.
- Change the model or the reasoning effort on its own, apart from any prompt change.
- Rename and refactor after the gate passes, as a change of its own.
