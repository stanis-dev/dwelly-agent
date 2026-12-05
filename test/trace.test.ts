import type { UIMessage } from "ai";
import { expect, test, vi } from "vitest";
import { reply } from "../src/agent/reply.ts";
import { evalSessionPrefix, getSession, getTurn, listSessions, startTurn } from "../src/harness/trace.ts";
import { openDb } from "../src/db/client.ts";
import { guardSays, readText, scriptedModel } from "./scripted-model.ts";

const question: UIMessage = {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "I'm ana@example.com. When does my lease end?" }],
};

test("a reply with one tool call leaves a turn with message guard, model, tool guard, tool, model steps", async () => {
    const db = openDb(":memory:");
    const { model } = scriptedModel([
        { tool: "lookupTenant", input: { email: "ana@example.com" } },
        { text: "Your lease ends on 31 August 2027." },
    ]);
    const { turnId, stream } = await reply(db, { sessionId: "c1", messages: [question], model, guardModel: guardSays(false) });
    expect(await readText(stream)).toBe("Your lease ends on 31 August 2027.");

    const turn = getTurn(db, turnId);
    expect(turn).toMatchObject({ sessionId: "c1", outcome: "answered", inputTokens: 250, outputTokens: 22 });
    expect(turn?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(turn?.steps.map(step => [step.kind, step.name])).toEqual([
        ["guard", "messageGuard"],
        ["model", "mock-model-id"],
        ["guard", "oneTenantPerChat"],
        ["tool", "lookupTenant"],
        ["model", "mock-model-id"],
    ]);
    expect(turn?.steps[3]).toMatchObject({
        input: { email: "ana@example.com" },
        output: { name: "Ana López", leaseEnds: "2027-08-31" },
    });
    expect(listSessions(db)).toMatchObject([{ id: "c1", turns: 1, errors: 0, warnings: 0, cost: null }]);
});

test("sessions list one row per chat, latest first, counting errors and warnings; eval sessions stay out", () => {
    const db = openDb(":memory:");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-05T10:00:00Z") });
    const says = (sessionId: string, text: string) => {
        vi.advanceTimersByTime(1000);
        const turn = startTurn(db, { sessionId, model: "m", system: "s" });
        turn.messageScreened(text, { flagged: false, category: "none", reason: "" }, "gpt-6-luna", Date.now(), {
            inputTokens: 1000,
            outputTokens: 100,
        } as never);
        return turn;
    };
    says("a", "Hi, my boiler is broken.").failed(new Error("model timed out"));
    says("b", "When does my lease end?").aborted();
    says("a", "Any news on the boiler?");
    const evalTurn = says(`${evalSessionPrefix}lease-end-1a2b3c4d`, "When does my lease end?");

    expect(listSessions(db).map(s => [s.id, s.turns, s.errors, s.warnings, s.cost])).toEqual([
        ["a", 2, 1, 0, expect.closeTo(0.0003, 10)],
        ["b", 1, 0, 1, expect.closeTo(0.00015, 10)],
    ]);
    const a = getSession(db, "a");
    expect(a?.person).toBeTruthy();
    expect(a?.property).toBeTruthy();
    expect(listSessions(db)[0]).toMatchObject({ person: a?.person, property: a?.property });
    expect(listSessions(db, { search: a?.person.slice(1, 5).toUpperCase() }).map(s => s.id)).toContain("a");
    expect(listSessions(db, { search: a?.property.slice(1, 5).toLowerCase() }).map(s => s.id)).toContain("a");
    expect(listSessions(db, { search: "no such name" })).toEqual([]);
    expect(listSessions(db, { sort: "turns", dir: "asc" }).map(s => s.id)).toEqual(["b", "a"]);
    expect(a?.turns.map(t => t.steps[0]?.input)).toEqual([
        { text: "Hi, my boiler is broken." },
        { text: "Any news on the boiler?" },
    ]);
    expect(getTurn(db, evalTurn.turnId)?.sessionId).toBe(`${evalSessionPrefix}lease-end-1a2b3c4d`);
    vi.useRealTimers();
});

test("each step is saved the moment it ends, so a turn cut off mid-way keeps what it did", () => {
    const db = openDb(":memory:");
    const turn = startTurn(db, { sessionId: "c1", model: "m", system: "s" });
    turn.guarded("oneTenantPerChat", { email: "ana@example.com" }, "not-applicable");

    expect(getTurn(db, turn.turnId)).toMatchObject({
        endedAt: null,
        outcome: null,
        steps: [{ kind: "guard", name: "oneTenantPerChat", output: "allowed" }],
    });
});
