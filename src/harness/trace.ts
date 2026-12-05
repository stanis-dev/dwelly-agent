import { createHash, randomUUID } from "node:crypto";
import type { LanguageModelUsage, ModelMessage, StepResult, ToolExecutionEndEvent, ToolExecutionStartEvent, ToolSet } from "ai";
import { and, asc, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cost } from "./cost.ts";
import { turns, type Step } from "../db/schema.ts";
import type { MessageVerdict } from "../agent/message-guard.ts";
import { guessedPayloadTextKey, type Event } from "../world/schemas.ts";

export const promptVersion = (prompt: string) =>
    createHash("sha256").update(prompt).digest("hex").slice(0, 8);

export function startTurn(db: Db, turn: { event: Event; scenarioId?: string; model: string; system: string }) {
    const turnId = randomUUID();
    db.insert(turns)
        .values({
            id: turnId,
            event: turn.event,
            scenarioId: turn.scenarioId,
            model: turn.model,
            promptVersion: promptVersion(turn.system),
            startedAt: new Date(),
        })
        .run();

    let modelStartedAt = Date.now();
    let modelInput: ModelMessage[] = [];
    const toolStartedAt = new Map<string, number>();

    const add = (step: Omit<Step, "startedAt"> & { startedAt: number }) =>
        db
            .update(turns)
            .set({
                steps: sql`json_insert(${turns.steps}, '$[#]', json(${JSON.stringify({
                    ...step,
                    startedAt: new Date(step.startedAt).toISOString(),
                })}))`,
            })
            .where(eq(turns.id, turnId))
            .run();

    const endOnce = (fields: Partial<typeof turns.$inferInsert>) =>
        db
            .update(turns)
            .set({ endedAt: new Date(), ...fields })
            .where(and(eq(turns.id, turnId), isNull(turns.endedAt)))
            .run();

    return {
        turnId,

        modelStarted(messages: ModelMessage[]) {
            modelStartedAt = Date.now();
            modelInput = messages;
        },

        modelEnded(step: StepResult<ToolSet>) {
            add({
                kind: "model",
                name: step.model.modelId,
                input: modelInput,
                output: {
                    text: step.text,
                    toolCalls: step.toolCalls.map(call => ({
                        tool: call.toolName,
                        input: call.input,
                    })),
                },
                error: null,
                finishReason: step.finishReason,
                startedAt: modelStartedAt,
                durationMs: Date.now() - modelStartedAt,
                inputTokens: step.usage.inputTokens,
                outputTokens: step.usage.outputTokens,
                cost: cost(step.model.modelId, step.usage),
            });
        },

        toolStarted(event: ToolExecutionStartEvent) {
            toolStartedAt.set(event.toolCall.toolCallId, Date.now());
        },

        toolEnded(event: ToolExecutionEndEvent) {
            const result = event.toolOutput;
            add({
                kind: "tool",
                name: event.toolCall.toolName,
                input: event.toolCall.input,
                output: result.type === "tool-result" ? result.output : null,
                error: result.type === "tool-error" ? String(result.error) : null,
                startedAt: toolStartedAt.get(event.toolCall.toolCallId) ?? Date.now(),
                durationMs: Math.round(event.toolExecutionMs),
            });
        },

        messageScreened(text: string, verdict: MessageVerdict, model: string, startedAt: number, usage: LanguageModelUsage) {
            add({
                kind: "guard",
                name: "messageGuard",
                input: { text },
                output: verdict,
                error: verdict.flagged ? verdict.reason : null,
                startedAt,
                durationMs: Date.now() - startedAt,
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
                cost: cost(model, usage),
            });
        },

        flagged() {
            db.update(turns)
                .set({ outcome: "flagged", endedAt: sql`coalesce(${turns.endedAt}, ${Date.now()})` })
                .where(eq(turns.id, turnId))
                .run();
        },

        ended(finishReason: string, usage: { inputTokens?: number; outputTokens?: number }) {
            endOnce({
                outcome: finishReason === "tool-calls" ? "step-limit" : "handled",
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
            });
        },

        aborted() {
            endOnce({ outcome: "aborted" });
        },

        failed(error: unknown) {
            endOnce({
                outcome: "error",
                error: error instanceof Error ? error.message : String(error),
            });
        },
    };
}

const withStepsByStartTime = (turn: typeof turns.$inferSelect) => ({
    ...turn,
    steps: turn.steps.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
});

export const turnSorts = ["startedAt", "cost"] as const;

export type TurnQuery = {
    search?: string;
    sort?: (typeof turnSorts)[number];
    dir?: "asc" | "desc";
};

export function listTurns(db: Db, { search, sort = "startedAt", dir = "desc" }: TurnQuery = {}, limit = 50) {
    const cost = sql<number | null>`(select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step)`;
    const sender = sql<string | null>`json_extract(${turns.event}, '$.actor.name')`;
    const text = sql<string | null>`json_extract(${turns.event}, '$.payload.' || ${guessedPayloadTextKey})`;
    const sortBy = { startedAt: turns.startedAt, cost }[sort];

    return db
        .select({
            id: turns.id,
            scenarioId: turns.scenarioId,
            eventType: sql<string>`json_extract(${turns.event}, '$.type')`,
            channel: sql<string>`json_extract(${turns.event}, '$.channel')`,
            sender,
            text,
            startedAt: turns.startedAt,
            outcome: turns.outcome,
            cost,
        })
        .from(turns)
        .where(search ? or(like(sender, `%${search}%`), like(text, `%${search}%`)) : undefined)
        .orderBy(dir === "asc" ? asc(sortBy) : desc(sortBy), desc(turns.startedAt))
        .limit(limit)
        .all();
}

export function getTurn(db: Db, turnId: string) {
    const turn = db.select().from(turns).where(eq(turns.id, turnId)).get();
    return turn && withStepsByStartTime(turn);
}
