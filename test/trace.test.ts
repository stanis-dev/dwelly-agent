import type { UIMessage } from "ai";
import { expect, test } from "vitest";
import { reply } from "../src/agent/reply.ts";
import { evalChatPrefix, getRun, listRuns, startRun } from "../src/agent/trace.ts";
import { openDb } from "../src/db/client.ts";
import { guardSays, readText, scriptedModel } from "./scripted-model.ts";

const question: UIMessage = {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "I'm ana@example.com. When does my lease end?" }],
};

test("a reply with one tool call leaves a run with message guard, model, tool guard, tool, model steps", async () => {
    const db = openDb(":memory:");
    const { model } = scriptedModel([
        { tool: "lookupTenant", input: { email: "ana@example.com" } },
        { text: "Your lease ends on 31 August 2027." },
    ]);
    const { runId, stream } = await reply(db, { chatId: "c1", messages: [question], model, guardModel: guardSays(false) });
    expect(await readText(stream)).toBe("Your lease ends on 31 August 2027.");

    const run = getRun(db, runId);
    expect(run).toMatchObject({ chatId: "c1", outcome: "answered", inputTokens: 250, outputTokens: 22 });
    expect(run?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(run?.steps.map(step => [step.kind, step.name])).toEqual([
        ["guard", "messageGuard"],
        ["model", "mock-model-id"],
        ["guard", "oneTenantPerChat"],
        ["tool", "lookupTenant"],
        ["model", "mock-model-id"],
    ]);
    expect(run?.steps[3]).toMatchObject({
        input: { email: "ana@example.com" },
        output: { name: "Ana López", leaseEnds: "2027-08-31" },
    });
    expect(listRuns(db)).toMatchObject([{ id: runId }]);
});

test("the runs list leaves eval runs out, and an eval run still opens by its id", () => {
    const db = openDb(":memory:");
    startRun(db, { chatId: "c1", model: "m", system: "s" });
    const evalRun = startRun(db, { chatId: `${evalChatPrefix}lease-end-1a2b3c4d`, model: "m", system: "s" });

    expect(listRuns(db).map(run => run.chatId)).toEqual(["c1"]);
    expect(getRun(db, evalRun.runId)?.chatId).toBe(`${evalChatPrefix}lease-end-1a2b3c4d`);
});
