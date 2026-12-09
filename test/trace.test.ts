import { expect, test } from "vitest";
import { handleEvent } from "../src/agent/handle-event.ts";
import { screenMessage } from "../src/agent/message-guard.ts";
import { getTurn } from "../src/db/turns.ts";
import { traceTurn } from "../src/harness/trace.ts";
import { openDb, type Db } from "../src/db/client.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import { eventText, type Event } from "../src/world/schemas.ts";
import { leakReport, tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

import { turns } from "../src/db/schema.ts";
const screenedTurn = (db: Db, { event, scenarioId }: { event: Event; scenarioId: string | null }, afterScreen: () => void) =>
    traceTurn(db, { event, scenarioId, model: "gpt-6-luna", system: "s" }, async () => {
        await screenMessage(eventText(event), guardSays(cleanVerdict, 0));
        afterScreen();
        return "handled";
    });

test("an event with one tool call leaves a turn with guard, model, tool, model steps", async () => {
    const db = openDb(":memory:");
    const event = tenantEmail("Water is pouring through my bathroom ceiling!", "Emma Clarke");
    const { model, prompts } = scriptedModel([{ tool: "createCase", input: leakReport }, { text: "Opened an emergency case." }], 0);

    const turnId = await handleEvent(db, {
        event,
        scenarioId: null,
        agent: { model: model, world: evalWorld(fakeWorldApi()) },
        guard: guardSays(cleanVerdict, 0),
    });

    const turn = getTurn(db, turnId);
    expect(turn).toMatchObject({ event, scenarioId: null, model: "gpt-6-luna", outcome: "handled", error: null });
    expect(turn?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(turn?.steps.map(step => [step.kind, step.name])).toEqual([
        ["model", "message-guard"],
        ["model", "agent"],
        ["tool", "createCase"],
        ["model", "agent"],
    ]);
    expect(turn?.steps[1]).toMatchObject({ model: "gpt-6-luna", inputTokens: 100, outputTokens: 10, cost: 0.000015 });
    expect(turn?.steps[2]).toMatchObject({ input: leakReport, output: { status: "open", urgency: "emergency" } });
    expect(JSON.stringify(prompts[0])).toContain("message.received");
});

test("a model call that reasoned keeps its reasoning summary and its reasoning tokens on the step", async () => {
    const db = openDb(":memory:");
    const reasoned = { tool: "createCase", input: leakReport, reasoning: "**Checking leak location**", reasoningTokens: 42 };
    const { model } = scriptedModel([reasoned, { text: "" }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my bathroom ceiling!", "Emma Clarke"),
        scenarioId: null,
        agent: { model, world: evalWorld(fakeWorldApi()) },
        guard: guardSays(cleanVerdict, 0),
    });

    const [guard, decided, , stopped] = getTurn(db, turnId)?.steps ?? [];
    expect(guard).toMatchObject({ output: { reasoning: "" }, reasoningTokens: 0 });
    expect(decided).toMatchObject({ output: { reasoning: "**Checking leak location**", toolCalls: [{ tool: "createCase" }] }, reasoningTokens: 42 });
    expect(stopped).toMatchObject({ output: { reasoning: "" }, reasoningTokens: 0 });
});

test("each step is saved the moment it ends, so a turn cut off mid-way keeps what it did", async () => {
    const db = openDb(":memory:");
    let midway: ReturnType<typeof getTurn>;

    await screenedTurn(db, { event: tenantEmail("Hello", "Emma Clarke"), scenarioId: null }, () => {
        midway = getTurn(db, db.select({ id: turns.id }).from(turns).all()[0].id);
    });

    expect(midway).toMatchObject({ endedAt: null, outcome: null, steps: [{ kind: "model", name: "message-guard" }] });
});

test("a traced model call outside a turn still answers", async () => {
    expect(await screenMessage("Hello", guardSays(cleanVerdict, 0))).toEqual(cleanVerdict);
});
