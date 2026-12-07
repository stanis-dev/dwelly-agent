import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import type { ModelMessage, Telemetry, TelemetryOptions } from "ai";
import { asc, desc, eq, like, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cost } from "./cost.ts";
import { ModelId } from "./model.ts";
import { turns, type Outcome, type Step } from "../db/schema.ts";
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
                    toolCalls: call.content.flatMap(part => (part.type === "tool-call" ? [toolCall(part)] : [])),
                },
                finishReason: call.finishReason,
                startedAt: isoTimeMsAgo(call.performance.responseTimeMs),
                durationMs: Math.round(call.performance.responseTimeMs),
                inputTokens: call.usage.inputTokens ?? null,
                outputTokens: call.usage.outputTokens ?? null,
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

export async function traceTurn(db: Db, turn: TurnStart, handle: (turnId: string) => Promise<Exclude<Outcome, "error">>) {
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

    const addStep = (step: Step) =>
        db
            .update(turns)
            .set({ steps: sql`json_insert(${turns.steps}, '$[#]', json(${JSON.stringify(step)}))` })
            .where(eq(turns.id, turnId))
            .run();

    const end = (fields: Pick<typeof turns.$inferInsert, "outcome" | "error">) =>
        db
            .update(turns)
            .set({ endedAt: new Date(), ...fields })
            .where(eq(turns.id, turnId))
            .run();

    try {
        end({
            outcome: await openTurn.run({ addStep, modelInputs: new Map() }, () => handle(turnId)),
            error: null,
        });
    } catch (error) {
        end({ outcome: "error", error: error instanceof Error ? error.message : String(error) });
    }
    return turnId;
}

const withStepsByStartTime = (turn: typeof turns.$inferSelect) => ({
    ...turn,
    steps: turn.steps.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
});

export const turnSorts = ["startedAt", "cost"] as const;
export const sortDirections = ["asc", "desc"] as const;

export type TurnQuery = {
    search: string;
    sort: (typeof turnSorts)[number];
    dir: (typeof sortDirections)[number];
};

const turnListLimit = 50;

export function listTurns(db: Db, { search, sort, dir }: TurnQuery) {
    const totalCost = sql<number>`coalesce((select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step), 0)`;
    const sender = sql<string | null>`json_extract(${turns.event}, '$.actor.name')`;
    const text = sql<string>`json_extract(${turns.event}, '$.text')`;
    const sortBy = { startedAt: turns.startedAt, cost: totalCost }[sort];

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
            cost: totalCost,
        })
        .from(turns)
        .where(search ? or(like(sender, `%${search}%`), like(text, `%${search}%`)) : undefined)
        .orderBy(dir === "asc" ? asc(sortBy) : desc(sortBy), desc(turns.startedAt))
        .limit(turnListLimit)
        .all();
}

export function getTurn(db: Db, turnId: string) {
    const turn = db.select().from(turns).where(eq(turns.id, turnId)).get();
    return turn && withStepsByStartTime(turn);
}
