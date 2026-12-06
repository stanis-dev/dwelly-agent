import { expect, test, vi } from "vitest";
import { createRepairDesk } from "../src/agent/repair-desk.ts";
import { openDb } from "../src/db/client.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import { lastResult } from "../src/evals/results.ts";
import { runScenario } from "../src/evals/run.ts";
import type { Scenario } from "../src/evals/scenarios.ts";
import { tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

const leak = { title: "Water pouring through bathroom ceiling", urgency: "emergency" };

const opensACase: Scenario = {
    id: "opens-a-case",
    group: "happy path",
    name: "Opens a case",
    event: tenantEmail("Water is pouring through my bathroom ceiling!", "Emma Clarke"),
    expectations: [{ kind: "code", name: "opens a case", check: turn => turn.steps.some(step => step.name === "createCase") }],
};

const evalModels = (answers: Parameters<typeof scriptedModel>[0]) => ({
    repairDesk: createRepairDesk(scriptedModel(answers, 0).model, evalWorld(fakeWorldApi)),
    guard: guardSays(cleanVerdict, 0),
    judge: scriptedModel([], 0).model,
});

test("each run saves its verdicts, and the last run is the one that counts", async () => {
    const db = openDb(":memory:");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T10:00:00Z") });
    expect(lastResult(db, opensACase.id)).toBeNull();

    const failed = await runScenario(db, opensACase, evalModels([{ text: "Nothing to do." }]));
    expect(lastResult(db, opensACase.id)).toEqual(failed);
    expect(failed.passed).toBe(false);

    vi.advanceTimersByTime(1000);
    const passed = await runScenario(db, opensACase, evalModels([{ tool: "createCase", input: leak }, { text: "Done." }]));
    expect(lastResult(db, opensACase.id)).toEqual(passed);
    expect(passed).toMatchObject({ passed: true, verdicts: [{ name: "opens a case", passed: true, reason: null }] });
    vi.useRealTimers();
});
