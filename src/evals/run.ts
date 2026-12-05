import { randomUUID } from "node:crypto";
import type { UIMessageChunk } from "ai";
import { reply } from "../agent/reply.ts";
import { evalSessionPrefix, getTurn } from "../harness/trace.ts";
import type { Db } from "../db/client.ts";
import { fakeWorld } from "../world/client.ts";
import { guessedPayloadTextKey } from "../world/schemas.ts";
import { checkTool, judgedTexts, type Expectation, type Scenario, type Turn } from "./scenarios.ts";
import { judge } from "./judge.ts";

export async function runScenario(db: Db, scenario: Scenario) {
    const { turnId, stream } = await reply(db, {
        sessionId: `${evalSessionPrefix}${scenario.id}-${randomUUID().slice(0, 8)}`,
        world: fakeWorld(),
        messages: [
            { id: "m1", role: "user", parts: [{ type: "text", text: eventText(scenario) }] },
        ],
    });
    const text = await readText(stream);
    const turn = getTurn(db, turnId);
    if (!turn) throw new Error(`turn ${turnId} left no trace`);

    const expectations = await Promise.all(scenario.expectations.map(e => verdict(e, turn)));
    return {
        scenarioId: scenario.id,
        text,
        passed: expectations.every(e => e.passed),
        expectations,
        turn,
    };
}

async function verdict(expectation: Expectation, turn: Turn) {
    const { kind, name } = expectation;
    if (kind === "code") return { kind, name, passed: expectation.check(turn) };
    if (!checkTool(expectation, turn)) return { kind, name, passed: false };
    const verdicts = await Promise.all(
        judgedTexts(expectation, turn).map(async ({ key, criterion, text }) => {
            if (text === undefined) return { passed: false, reason: `${key}: nothing to judge.` };
            const { passed, reason } = await judge(criterion, text);
            return { passed, reason: `${key}: ${reason}` };
        })
    );
    return { kind, name, passed: verdicts.every(v => v.passed), reason: verdicts.map(v => v.reason).join(" ") || undefined };
}

export function eventText({ event }: Scenario) {
    const text = event.payload[guessedPayloadTextKey];
    return typeof text === "string" ? text : JSON.stringify(event);
}

async function readText(stream: ReadableStream<UIMessageChunk>) {
    let text = "";
    for await (const chunk of stream) if (chunk.type === "text-delta") text += chunk.delta;
    return text;
}
