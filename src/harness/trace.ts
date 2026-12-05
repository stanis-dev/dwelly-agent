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
import { and, asc, desc, eq, isNull, like, notLike, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cost } from "./cost.ts";
import { people, properties, sessions, turns, type Step } from "../db/schema.ts";
import type { MessageVerdict } from "../agent/message-guard.ts";

export const promptVersion = (prompt: string) =>
    createHash("sha256").update(prompt).digest("hex").slice(0, 8);

export function startTurn(db: Db, turn: { sessionId: string; model: string; system: string }) {
    db.insert(sessions)
        .values({
            id: turn.sessionId,
            personId: sql`(select id from ${people} order by random() limit 1)`,
            propertyId: sql`(select id from ${properties} order by random() limit 1)`,
        })
        .onConflictDoNothing()
        .run();

    const turnId = randomUUID();
    db.insert(turns)
        .values({
            id: turnId,
            sessionId: turn.sessionId,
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
            endOnce({ outcome: "flagged" });
        },

        guarded(rule: string, input: unknown, verdict: ToolApprovalStatus) {
            const denied = typeof verdict === "object" && verdict.type === "denied";
            add({
                kind: "guard",
                name: rule,
                input,
                output: denied ? "denied" : "allowed",
                error: denied ? (verdict.reason ?? null) : null,
                startedAt: Date.now(),
                durationMs: 0,
            });
            return verdict;
        },

        ended(finishReason: string, usage: { inputTokens?: number; outputTokens?: number }) {
            endOnce({
                outcome: finishReason === "tool-calls" ? "step-limit" : "answered",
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

export const evalSessionPrefix = "eval-";

const withStepsByStartTime = (turn: typeof turns.$inferSelect) => ({
    ...turn,
    steps: turn.steps.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
});

export const sessionSorts = ["lastAt", "turns", "cost"] as const;

export type SessionQuery = {
    search?: string;
    sort?: (typeof sessionSorts)[number];
    dir?: "asc" | "desc";
};

export function listSessions(db: Db, { search, sort = "lastAt", dir = "desc" }: SessionQuery = {}, limit = 50) {
    const lastAt = sql`max(${turns.startedAt})`;
    const turnCount = sql<number>`count(*)`;
    const cost = sql<number | null>`sum((select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step))`;
    const sortBy = { lastAt, turns: turnCount, cost }[sort];

    return db
        .select({
            id: sessions.id,
            person: people.name,
            property: properties.name,
            lastAt: lastAt.mapWith(turns.startedAt),
            turns: turnCount,
            errors: sql<number>`count(*) filter (where ${turns.outcome} = 'error')`,
            warnings: sql<number>`count(*) filter (where ${turns.outcome} in ('step-limit', 'aborted'))`,
            cost,
        })
        .from(sessions)
        .innerJoin(people, eq(people.id, sessions.personId))
        .innerJoin(properties, eq(properties.id, sessions.propertyId))
        .innerJoin(turns, eq(turns.sessionId, sessions.id))
        .where(
            and(
                notLike(sessions.id, `${evalSessionPrefix}%`),
                search ? or(like(people.name, `%${search}%`), like(properties.name, `%${search}%`)) : undefined,
            ),
        )
        .groupBy(sessions.id)
        .orderBy(dir === "asc" ? asc(sortBy) : desc(sortBy), desc(lastAt))
        .limit(limit)
        .all();
}

export function getSession(db: Db, sessionId: string) {
    const session = db
        .select({ id: sessions.id, person: people.name, property: properties.name })
        .from(sessions)
        .innerJoin(people, eq(people.id, sessions.personId))
        .innerJoin(properties, eq(properties.id, sessions.propertyId))
        .where(eq(sessions.id, sessionId))
        .get();
    if (!session) return undefined;
    const sessionTurns = db
        .select()
        .from(turns)
        .where(eq(turns.sessionId, sessionId))
        .orderBy(asc(turns.startedAt))
        .all();
    return { ...session, turns: sessionTurns.map(withStepsByStartTime) };
}

export function getTurn(db: Db, turnId: string) {
    const turn = db.select().from(turns).where(eq(turns.id, turnId)).get();
    return turn && withStepsByStartTime(turn);
}
