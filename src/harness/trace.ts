import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import type { ModelMessage, Telemetry, TelemetryOptions } from "ai";
import type { Db } from "../db/client.ts";
import { cost } from "./cost.ts";
import { ModelId } from "./model.ts";
import type { Outcome, Step } from "../db/schema.ts";
import { saveEndedTurn, saveStartedTurn, saveStep } from "../db/turns.ts";
import type { Event } from "../world/schemas.ts";

const promptVersion = (prompt: string) => createHash("sha256").update(prompt).digest("hex").slice(0, 8);

const toolCall = (part: { toolName: string; input: unknown }) => ({ tool: part.toolName, input: part.input });

const isoTimeMsAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

type OpenTurn = { addStep: (step: Step) => void; modelInputs: Map<string, ModelMessage[]> };

const openTurn = new AsyncLocalStorage<OpenTurn>();

const inOpenTurn = (record: (turn: OpenTurn) => void) => {
    const turn = openTurn.getStore();
    if (turn) {
        record(turn);
    }
};

const turnSteps: Telemetry = {
    onLanguageModelCallStart(call) {
        inOpenTurn(turn => turn.modelInputs.set(call.callId, call.messages));
    },

    onLanguageModelCallEnd(call) {
        inOpenTurn(turn => {
            const model = ModelId.parse(call.modelId);
            turn.addStep({
                kind: "model",
                name: call.functionId ?? model,
                model,
                input: turn.modelInputs.get(call.callId) ?? [],
                output: {
                    text: call.content.flatMap(part => (part.type === "text" ? [part.text] : [])).join(""),
                    reasoning: call.content.flatMap(part => (part.type === "reasoning" && part.text ? [part.text] : [])).join("\n\n"),
                    toolCalls: call.content.flatMap(part => (part.type === "tool-call" ? [toolCall(part)] : [])),
                },
                finishReason: call.finishReason,
                startedAt: isoTimeMsAgo(call.performance.responseTimeMs),
                durationMs: Math.round(call.performance.responseTimeMs),
                inputTokens: call.usage.inputTokens ?? null,
                outputTokens: call.usage.outputTokens ?? null,
                reasoningTokens: call.usage.outputTokenDetails.reasoningTokens ?? null,
                cost: cost(model, call.usage),
            });
        });
    },

    onToolExecutionEnd(execution) {
        const result = execution.toolOutput;
        inOpenTurn(turn =>
            turn.addStep({
                kind: "tool",
                name: execution.toolCall.toolName,
                input: execution.toolCall.input,
                output: result.type === "tool-result" ? result.output : null,
                error: result.type === "tool-error" ? String(result.error) : null,
                startedAt: isoTimeMsAgo(execution.toolExecutionMs),
                durationMs: Math.round(execution.toolExecutionMs),
            })
        );
    },
};

export const traced = (functionId: string): TelemetryOptions => ({
    integrations: [turnSteps],
    functionId,
});

export async function collectSteps<T>(work: () => Promise<T>) {
    const steps: Step[] = [];
    const result = await openTurn.run({ addStep: step => steps.push(step), modelInputs: new Map() }, work);
    return { result, steps };
}

type TurnStart = { event: Event; scenarioId: string | null; model: ModelId; system: string };

export async function traceTurn(db: Db, { system, ...turn }: TurnStart, handle: (turnId: string) => Promise<Exclude<Outcome, "error">>) {
    const turnId = randomUUID();
    saveStartedTurn(db, { id: turnId, ...turn, promptVersion: promptVersion(system) });
    const recording = { addStep: (step: Step) => saveStep(db, turnId, step), modelInputs: new Map() };

    try {
        saveEndedTurn(db, turnId, { outcome: await openTurn.run(recording, () => handle(turnId)), error: null });
    } catch (error) {
        saveEndedTurn(db, turnId, { outcome: "error", error: error instanceof Error ? error.message : String(error) });
    }
    return turnId;
}
