import { randomUUID } from "node:crypto";
import type { UIMessageChunk } from "ai";
import { reply } from "../agent/reply.ts";
import { getRun } from "../agent/trace.ts";
import type { Db } from "../db/client.ts";
import type { EvalCase } from "./cases.ts";

// Sends the case's message to the real agent, waits for the whole reply, then checks every expectation.
export async function runCase(db: Db, evalCase: EvalCase) {
    const { runId, stream } = await reply(db, {
        chatId: `eval-${evalCase.id}-${randomUUID().slice(0, 8)}`,
        messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: evalCase.message }] }],
    });
    const text = await readText(stream);
    const run = getRun(db, runId);
    if (!run) throw new Error(`run ${runId} left no trace`);

    const expectations = evalCase.expectations.map(e => ({ name: e.name, passed: e.check({ text, run }) }));
    return { caseId: evalCase.id, runId, text, passed: expectations.every(e => e.passed), expectations };
}

async function readText(stream: ReadableStream<UIMessageChunk>) {
    let text = "";
    for await (const chunk of stream) if (chunk.type === "text-delta") text += chunk.delta;
    return text;
}
