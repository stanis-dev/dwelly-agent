import { expect, test, vi } from "vitest";
import { handleEvent } from "../src/agent/handle-event.ts";
import { screenMessage } from "../src/agent/message-guard.ts";
import { createRepairDesk } from "../src/agent/repair-desk.ts";
import { getTurn, listTurns, traceTurn, type TurnQuery } from "../src/harness/trace.ts";
import { openDb, type Db } from "../src/db/client.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import type { Event } from "../src/world/schemas.ts";
import { tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

const leak = { title: "Water pouring through bathroom ceiling", urgency: "emergency" };
const latestFirst: TurnQuery = { search: "", sort: "startedAt", dir: "desc" };
const guardCallCost = (150 * 0.1 + 12 * 0.5) / 1_000_000;

const timesOut = () => {
    throw new Error("model timed out");
};

const screenedTurn = (db: Db, { event, scenarioId }: { event: Event; scenarioId: string | null }, afterScreen: () => void) =>
    traceTurn(db, { event, scenarioId, model: "gpt-6-luna", system: "s" }, async () => {
        await screenMessage(event.text, guardSays(cleanVerdict, 0));
        afterScreen();
        return "handled";
    });

test("an event with one tool call leaves a turn with guard, model, tool, model steps", async () => {
    const db = openDb(":memory:");
    const event = tenantEmail("Water is pouring through my bathroom ceiling!", "Emma Clarke");
    const { model, prompts } = scriptedModel([{ tool: "createCase", input: leak }, { text: "Opened an emergency case." }], 0);

    const turnId = await handleEvent(db, {
        event,
        scenarioId: null,
        repairDesk: createRepairDesk(model, evalWorld(fakeWorldApi)),
        guard: guardSays(cleanVerdict, 0),
    });

    const turn = getTurn(db, turnId);
    expect(turn).toMatchObject({ event, scenarioId: null, model: "gpt-6-luna", outcome: "handled", error: null });
    expect(turn?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(turn?.steps.map(step => [step.kind, step.name])).toEqual([
        ["model", "message-guard"],
        ["model", "repair-desk"],
        ["tool", "createCase"],
        ["model", "repair-desk"],
    ]);
    expect(turn?.steps[1]).toMatchObject({ model: "gpt-6-luna", inputTokens: 100, outputTokens: 10, cost: 0.000015 });
    expect(turn?.steps[2]).toMatchObject({ input: leak, output: { status: "open", urgency: "emergency" } });
    expect(JSON.stringify(prompts[0])).toContain("message.received");
});

test("turns list one row per event, latest first, with sender, text and cost", async () => {
    const db = openDb(":memory:");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T10:00:00Z") });
    await screenedTurn(db, { event: tenantEmail("My boiler is broken.", "Emma Clarke"), scenarioId: null }, timesOut);
    vi.advanceTimersByTime(1000);
    await screenedTurn(db, { event: tenantEmail("The front door lock is stuck.", "Tomasz Nowak"), scenarioId: "stuck-lock" }, () => {});

    expect(listTurns(db, latestFirst).map(t => [t.sender, t.text, t.scenarioId, t.outcome, t.cost])).toEqual([
        ["Tomasz Nowak", "The front door lock is stuck.", "stuck-lock", "handled", expect.closeTo(guardCallCost, 10)],
        ["Emma Clarke", "My boiler is broken.", null, "error", expect.closeTo(guardCallCost, 10)],
    ]);
    expect(getTurn(db, listTurns(db, latestFirst)[1].id)?.error).toBe("model timed out");
    expect(listTurns(db, { ...latestFirst, search: "BOILER" }).map(t => t.sender)).toEqual(["Emma Clarke"]);
    expect(listTurns(db, { ...latestFirst, search: "nowak" }).map(t => t.sender)).toEqual(["Tomasz Nowak"]);
    expect(listTurns(db, { ...latestFirst, search: "no such words" })).toEqual([]);
    expect(listTurns(db, { ...latestFirst, dir: "asc" }).map(t => t.sender)).toEqual(["Emma Clarke", "Tomasz Nowak"]);
    vi.useRealTimers();
});

test("each step is saved the moment it ends, so a turn cut off mid-way keeps what it did", async () => {
    const db = openDb(":memory:");
    let midway: ReturnType<typeof getTurn>;

    await screenedTurn(db, { event: tenantEmail("Hello", "Emma Clarke"), scenarioId: null }, () => {
        midway = getTurn(db, listTurns(db, latestFirst)[0].id);
    });

    expect(midway).toMatchObject({ endedAt: null, outcome: null, steps: [{ kind: "model", name: "message-guard" }] });
});

test("a traced model call outside a turn still answers", async () => {
    expect(await screenMessage("Hello", guardSays(cleanVerdict, 0))).toEqual(cleanVerdict);
});
