import { createHash, randomUUID } from "node:crypto";
import type {
    LanguageModelUsage,
    ModelMessage,
    StepResult,
    ToolApprovalStatus,
    ToolExecutionEndEvent,
    ToolExecutionStartEvent,
    ToolSet,
} from "ai";
import { and, asc, desc, eq, isNull, notLike } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { runs, steps } from "../db/schema.ts";
import type { MessageVerdict } from "./message-guard.ts";

export const promptVersion = (prompt: string) =>
    createHash("sha256").update(prompt).digest("hex").slice(0, 8);

// Records one /chat call as a run, plus a row for each model call and tool call in it.
// reply.ts feeds it from streamText's callbacks.
export function startRun(db: Db, run: { chatId: string; model: string; system: string }) {
    const runId = randomUUID();
    db.insert(runs)
        .values({
            id: runId,
            chatId: run.chatId,
            model: run.model,
            promptVersion: promptVersion(run.system),
            startedAt: new Date(),
        })
        .run();

    let modelStartedAt = Date.now();
    let modelInput: ModelMessage[] = [];
    const toolStartedAt = new Map<string, number>();

    // The first ending wins: a run flagged by the guard stays flagged when the agent's abort lands after.
    const end = (fields: Partial<typeof runs.$inferInsert>) =>
        db
            .update(runs)
            .set({ endedAt: new Date(), ...fields })
            .where(and(eq(runs.id, runId), isNull(runs.endedAt)))
            .run();

    return {
        runId,

        modelStarted(messages: ModelMessage[]) {
            modelStartedAt = Date.now();
            modelInput = messages;
        },

        modelEnded(step: StepResult<ToolSet>) {
            db.insert(steps)
                .values({
                    runId,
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
                    finishReason: step.finishReason,
                    startedAt: new Date(modelStartedAt),
                    durationMs: Date.now() - modelStartedAt,
                    inputTokens: step.usage.inputTokens,
                    outputTokens: step.usage.outputTokens,
                })
                .run();
        },

        toolStarted(event: ToolExecutionStartEvent) {
            toolStartedAt.set(event.toolCall.toolCallId, Date.now());
        },

        toolEnded(event: ToolExecutionEndEvent) {
            const result = event.toolOutput;
            db.insert(steps)
                .values({
                    runId,
                    kind: "tool",
                    name: event.toolCall.toolName,
                    input: event.toolCall.input,
                    output: result.type === "tool-result" ? result.output : null,
                    error: result.type === "tool-error" ? String(result.error) : null,
                    startedAt: new Date(toolStartedAt.get(event.toolCall.toolCallId) ?? Date.now()),
                    durationMs: Math.round(event.toolExecutionMs),
                })
                .run();
        },

        messageScreened(text: string, verdict: MessageVerdict, startedAt: number, usage: LanguageModelUsage) {
            db.insert(steps)
                .values({
                    runId,
                    kind: "guard",
                    name: "messageGuard",
                    input: { text },
                    output: verdict,
                    error: verdict.flagged ? verdict.reason : null,
                    startedAt: new Date(startedAt),
                    durationMs: Date.now() - startedAt,
                    inputTokens: usage.inputTokens,
                    outputTokens: usage.outputTokens,
                })
                .run();
        },

        flagged() {
            end({ outcome: "flagged" });
        },

        // Records a guard's verdict on one tool call and hands the verdict back to streamText.
        guarded(rule: string, input: unknown, verdict: ToolApprovalStatus) {
            const denied = typeof verdict === "object" && verdict.type === "denied";
            db.insert(steps)
                .values({
                    runId,
                    kind: "guard",
                    name: rule,
                    input,
                    output: denied ? "denied" : "allowed",
                    error: denied ? (verdict.reason ?? null) : null,
                    startedAt: new Date(),
                    durationMs: 0,
                })
                .run();
            return verdict;
        },

        // A run that still wants to call tools after its last allowed step hit the step limit.
        ended(finishReason: string, usage: { inputTokens?: number; outputTokens?: number }) {
            end({
                outcome: finishReason === "tool-calls" ? "step-limit" : "answered",
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
            });
        },

        aborted() {
            end({ outcome: "aborted" });
        },

        failed(error: unknown) {
            end({
                outcome: "error",
                error: error instanceof Error ? error.message : String(error),
            });
        },
    };
}

// Eval runs carry this at the start of their chat id (src/evals/run.ts sets it).
export const evalChatPrefix = "eval-";

// Latest chat runs first. Eval runs stay out: the evals page shows those.
export function listRuns(db: Db, limit = 50) {
    return db
        .select()
        .from(runs)
        .where(notLike(runs.chatId, `${evalChatPrefix}%`))
        .orderBy(desc(runs.startedAt))
        .limit(limit)
        .all();
}

export function getRun(db: Db, runId: string) {
    const run = db.select().from(runs).where(eq(runs.id, runId)).get();
    if (!run) return undefined;
    const runSteps = db
        .select()
        .from(steps)
        .where(eq(steps.runId, runId))
        .orderBy(asc(steps.startedAt), asc(steps.id))
        .all();
    return { ...run, steps: runSteps };
}
