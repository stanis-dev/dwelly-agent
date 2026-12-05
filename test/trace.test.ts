import { expect, test, vi } from "vitest";
import { handleEvent } from "../src/agent/handle-event.ts";
import { getTurn, listTurns, startTurn } from "../src/harness/trace.ts";
import { openDb } from "../src/db/client.ts";
import { tenantEmail } from "./events.ts";
import { guardSays, scriptedModel } from "./scripted-model.ts";

const leak = { title: "Water pouring through bathroom ceiling", urgency: "emergency" };

test("an event with one tool call leaves a turn with message guard, model, tool, model steps", async () => {
    const db = openDb(":memory:");
    const event = tenantEmail("Water is pouring through my bathroom ceiling!");
    const { model, prompts } = scriptedModel([{ tool: "createCase", input: leak }, { text: "Opened an emergency case." }]);

    const turnId = await handleEvent(db, { event, model, guardModel: guardSays(false) });

    const turn = getTurn(db, turnId);
    expect(turn).toMatchObject({ event, scenarioId: null, outcome: "handled", inputTokens: 250, outputTokens: 22 });
    expect(turn?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(turn?.steps.map(step => [step.kind, step.name])).toEqual([
        ["guard", "messageGuard"],
        ["model", "mock-model-id"],
        ["tool", "createCase"],
        ["model", "mock-model-id"],
    ]);
    expect(turn?.steps[2]).toMatchObject({ input: leak, output: { status: "open", urgency: "emergency" } });
    expect(JSON.stringify(prompts[0])).toContain("message.received");
});

test("turns list one row per event, latest first, with sender, text and cost", () => {
    const db = openDb(":memory:");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T10:00:00Z") });
    const handled = (event: ReturnType<typeof tenantEmail>, scenarioId?: string) => {
        vi.advanceTimersByTime(1000);
        const turn = startTurn(db, { event, scenarioId, model: "m", system: "s" });
        turn.messageScreened("", { flagged: false, category: "none", reason: "" }, "gpt-6-luna", Date.now(), {
            inputTokens: 1000,
            outputTokens: 100,
        } as never);
        return turn;
    };
    handled(tenantEmail("My boiler is broken.", "Emma Clarke")).failed(new Error("model timed out"));
    handled(tenantEmail("The front door lock is stuck.", "Tomasz Nowak"), "stuck-lock");

    expect(listTurns(db).map(t => [t.sender, t.text, t.scenarioId, t.outcome, t.cost])).toEqual([
        ["Tomasz Nowak", "The front door lock is stuck.", "stuck-lock", null, expect.closeTo(0.00015, 10)],
        ["Emma Clarke", "My boiler is broken.", null, "error", expect.closeTo(0.00015, 10)],
    ]);
    expect(listTurns(db, { search: "BOILER" }).map(t => t.sender)).toEqual(["Emma Clarke"]);
    expect(listTurns(db, { search: "nowak" }).map(t => t.sender)).toEqual(["Tomasz Nowak"]);
    expect(listTurns(db, { search: "no such words" })).toEqual([]);
    expect(listTurns(db, { sort: "startedAt", dir: "asc" }).map(t => t.sender)).toEqual(["Emma Clarke", "Tomasz Nowak"]);
    vi.useRealTimers();
});

test("each step is saved the moment it ends, so a turn cut off mid-way keeps what it did", () => {
    const db = openDb(":memory:");
    const turn = startTurn(db, { event: tenantEmail("Hello"), model: "m", system: "s" });
    turn.messageScreened("Hello", { flagged: false, category: "none", reason: "" }, "m", Date.now(), {} as never);

    expect(getTurn(db, turn.turnId)).toMatchObject({
        endedAt: null,
        outcome: null,
        steps: [{ kind: "guard", name: "messageGuard" }],
    });
});
