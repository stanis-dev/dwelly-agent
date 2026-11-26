import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import type { UIMessage } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { expect, test } from "vitest";
import { reply } from "../src/agent/reply.ts";
import { getRun, listRuns } from "../src/agent/trace.ts";
import { openDb } from "../src/db/client.ts";

const usage = (input: number, output: number) => ({
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: 0 },
});

// A fake model that plays one scripted answer per call: first a tool call, then text.
const scriptedModel = () => {
    const answers: LanguageModelV4StreamPart[][] = [
        [
            { type: "tool-call", toolCallId: "call-1", toolName: "lookupTenant", input: '{"email":"ana@example.com"}' },
            { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage: usage(100, 10) },
        ],
        [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Your lease ends on 31 August 2027." },
            { type: "text-end", id: "t1" },
            { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage: usage(150, 12) },
        ],
    ];
    let call = 0;
    return new MockLanguageModelV4({
        doStream: async () => ({ stream: convertArrayToReadableStream(answers[call++]) }),
    });
};

const question: UIMessage = {
    id: "m1",
    role: "user",
    parts: [{ type: "text", text: "I'm ana@example.com. When does my lease end?" }],
};

test("a reply with one tool call leaves a run with model, tool, model steps", async () => {
    const db = openDb(":memory:");
    const { runId, result } = await reply(db, { chatId: "c1", messages: [question], model: scriptedModel() });
    expect(await result.text).toBe("Your lease ends on 31 August 2027.");

    const run = getRun(db, runId);
    expect(run).toMatchObject({ chatId: "c1", outcome: "answered", inputTokens: 250, outputTokens: 22 });
    expect(run?.promptVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(run?.steps.map(step => [step.kind, step.name])).toEqual([
        ["model", "mock-model-id"],
        ["tool", "lookupTenant"],
        ["model", "mock-model-id"],
    ]);
    expect(run?.steps[1]).toMatchObject({
        input: { email: "ana@example.com" },
        output: { name: "Ana López", leaseEnds: "2027-08-31" },
    });
    expect(listRuns(db)).toMatchObject([{ id: runId, steps: 3 }]);
});
