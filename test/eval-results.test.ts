import { expect, test, vi } from "vitest";
import { openDb } from "../src/db/client.ts";
import { cases } from "../src/db/schema.ts";
import { lastResult } from "../src/evals/results.ts";
import { runScenario } from "../src/evals/run.ts";
import type { Scenario } from "../src/evals/scenarios.ts";
import { leakReport, tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel, type Answer } from "./scripted-model.ts";

const opensACase: Scenario = {
    id: "opens-a-case",
    group: "archive",
    case: null,
    name: "Opens a case",
    startingState: { cases: [] },
    event: tenantEmail("Water is pouring through my bathroom ceiling!", "Emma Clarke"),
    expectations: [{ kind: "state", name: "one open emergency case", cases: [{ status: "open", classification: { urgency: "emergency" } }] }],
};

const models = (answers: Answer[]) => ({
    agent: scriptedModel(answers, 0).model,
    guard: guardSays(cleanVerdict, 0),
    judge: scriptedModel([], 0).model,
});

const opensTheCase = [{ tool: "createCase", input: leakReport }, { text: "Done." }];

test("each run saves its verdicts, and the last run is the one that counts", async () => {
    const db = openDb(":memory:");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T10:00:00Z") });
    expect(lastResult(db, opensACase.id)).toBeNull();

    const failed = await runScenario(db, opensACase, models([{ text: "Nothing to do." }]));
    expect(lastResult(db, opensACase.id)).toEqual(failed);
    expect(failed).toMatchObject({ passed: false, verdicts: [{ reason: "The state holds 0 cases; the scenario expects 1.", fields: [] }] });

    vi.advanceTimersByTime(1000);
    const passed = await runScenario(db, opensACase, models(opensTheCase));
    expect(lastResult(db, opensACase.id)).toEqual(passed);
    expect(passed).toMatchObject({
        passed: true,
        verdicts: [
            {
                name: "one open emergency case",
                reason: null,
                fields: [
                    { side: "case", row: 0, key: "status", got: "open", passed: true },
                    { side: "case", row: 0, key: "classification.urgency", got: "emergency", passed: true },
                ],
            },
        ],
    });
    vi.useRealTimers();
});

test("each run starts from the scenario's state, never from an earlier run's cases", async () => {
    const db = openDb(":memory:");
    await runScenario(db, opensACase, models(opensTheCase));
    const again = await runScenario(db, opensACase, models(opensTheCase));

    expect(again.passed).toBe(true);
    expect(db.select().from(cases).all()).toEqual([]);
});

test("a run's cost is the turn's model calls plus the judge's", async () => {
    const db = openDb(":memory:");
    const judgedReason: Scenario = {
        ...opensACase,
        id: "judged-reason",
        expectations: [{ kind: "state", name: "a judged reason", cases: [{ classification: { rationale: { $judge: "Names the light fitting." } } }] }],
    };
    const judge = scriptedModel([{ text: JSON.stringify({ passed: true, reason: "It names the light fitting." }) }], 0).model;

    const unjudged = await runScenario(db, opensACase, models(opensTheCase));
    const judged = await runScenario(db, judgedReason, { ...models(opensTheCase), judge });

    const oneTextAnswer = (150 * 0.1 + 12 * 0.5) / 1_000_000;
    expect(judged.passed).toBe(true);
    expect(judged.cost).toBeCloseTo(unjudged.cost + oneTextAnswer, 12);
    expect(lastResult(db, judgedReason.id)).toEqual(judged);
});
