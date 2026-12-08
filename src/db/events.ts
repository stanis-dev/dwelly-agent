import { and, eq, isNull, ne, notExists, or, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./client.ts";
import { evalResults, turns, worldEvents, type Step } from "./schema.ts";
import { getTurn } from "./turns.ts";
import type { Event } from "../world/schemas.ts";

type Receipt = typeof worldEvents.$inferSelect;
const escalationStatuses = ["flagged", "unsupported", "escalated"] as const;
const isEscalation = (status: string) => escalationStatuses.some(value => value === status);

export function actualTraces(db: Db) {
    return db
        .select({
            id: turns.id,
            event: turns.event,
            outcome: turns.outcome,
            error: turns.error,
            cost: sql<number>`coalesce((select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step), 0)`,
        })
        .from(turns)
        .leftJoin(evalResults, eq(evalResults.turnId, turns.id))
        .where(and(isNull(turns.scenarioId), isNull(evalResults.turnId)))
        .all();
}
type Trace = ReturnType<typeof actualTraces>[number];

function historicalDecision(steps: Step[]) {
    for (const step of steps) {
        if (step.kind !== "model") {
            continue;
        }
        if (step.name === "message-guard") {
            try {
                const verdict = z.object({ flagged: z.literal(true), category: z.string(), reason: z.string() }).safeParse(JSON.parse(step.output.text));
                if (verdict.success) {
                    return { status: "flagged", reason: verdict.data.reason, guardCategory: verdict.data.category } as const;
                }
            } catch {
                continue;
            }
        }
        const call = step.output.toolCalls.find(c => c.tool === "escalate" || c.tool === "deferToHuman");
        if (call) {
            const input = z.object({ reason: z.string() }).safeParse(call.input);
            return { status: "escalated", reason: input.data?.reason ?? "The agent requested human attention.", guardCategory: null } as const;
        }
    }
    return null;
}

function eventOutcome(status: string, trace: Trace | undefined) {
    if (isEscalation(status)) {
        return "escalated";
    }
    if (trace?.outcome === "error" || trace?.outcome === "step-limit") {
        return "error";
    }
    if (status === "skipped") {
        return "skipped";
    }
    return status === "handled" || trace?.outcome === "handled" ? "handled" : "unfinished";
}

type EventSource = { receipt: Receipt | null; trace: Trace | undefined; historical?: ReturnType<typeof historicalDecision> };
function describe(session: string, event: Event, { receipt, trace, historical }: EventSource) {
    const traceStatus = historical?.status ?? trace?.outcome;
    let status = receipt?.status ?? traceStatus ?? "started";
    if (!isEscalation(status) && traceStatus && isEscalation(traceStatus)) {
        status = traceStatus;
    }
    const outcome = eventOutcome(status, trace);
    let reason = receipt?.escalationReason ?? historical?.reason ?? trace?.error ?? null;
    if (status === "unsupported") {
        reason = `No handler for event type "${event.type}".`;
    }
    if (trace?.outcome === "step-limit" && !reason) {
        reason = "The agent reached its step limit.";
    }
    if (outcome === "escalated" && !reason) {
        reason = "No structured reason was recorded. Inspect the event and its trace.";
    }
    return {
        session,
        key: String(receipt?.nextCursor ?? trace?.id),
        nextCursor: receipt?.nextCursor ?? null,
        eventId: event.id,
        type: event.type,
        sender: event.actor?.name ?? null,
        occurredAt: event.occurred_at,
        text: event.text,
        outcome,
        status,
        reason,
        guardCategory: receipt?.guardCategory ?? historical?.guardCategory ?? null,
        turnId: trace?.id ?? null,
        cost: trace?.cost ?? null,
        event,
    };
}
export type EventRecord = ReturnType<typeof describe>;

const eventKey = (event: Event) => JSON.stringify([event.id, event.cursor]);

type History = {
    traces?: Trace[];
    sharedTraces?: ReadonlyMap<string, Trace>;
    copied?: ReadonlySet<string>;
};

export function sourceEvents(db: Db, session: string, history: History) {
    const traces = history.traces ?? actualTraces(db);
    const byId = new Map(traces.map(trace => [trace.id, trace]));
    const byEvent = new Map<string, Trace | null>();
    for (const trace of traces) {
        const key = eventKey(trace.event);
        byEvent.set(key, byEvent.has(key) ? null : trace);
    }
    const records: EventRecord[] = [];
    const linked = new Set<string>();
    // Older session files can be inspected without opening them for migration.
    const columns = new Set(db.all<{ name: string }>(sql`SELECT name FROM pragma_table_info('world_events')`).map(column => column.name));
    const turnId = columns.has("turn_id") ? worldEvents.turnId : sql<null>`null`;
    const reason = columns.has("review_reason") ? sql<string | null>`review_reason` : sql<null>`null`;
    const linkedEval = db
        .select({ id: turns.id })
        .from(turns)
        .leftJoin(evalResults, eq(evalResults.turnId, turns.id))
        .where(and(eq(turns.id, turnId), or(isNotNull(turns.scenarioId), isNotNull(evalResults.turnId))));
    const receipts = db
        .select({
            nextCursor: worldEvents.nextCursor,
            event: worldEvents.event,
            status: sql<Receipt["status"]>`CASE WHEN ${worldEvents.status} = 'deferred' THEN 'escalated' ELSE ${worldEvents.status} END`,
            escalationReason: columns.has("escalation_reason") ? worldEvents.escalationReason : reason,
            guardCategory: columns.has("guard_category") ? worldEvents.guardCategory : sql<null>`null`,
            turnId,
        })
        .from(worldEvents)
        .where(and(ne(worldEvents.status, "empty"), ne(worldEvents.status, "duplicate"), notExists(linkedEval)))
        .all();
    for (const receipt of receipts) {
        if (!receipt.event) {
            continue;
        }
        const trace = receipt.turnId
            ? (byId.get(receipt.turnId) ?? history.sharedTraces?.get(receipt.turnId))
            : (byEvent.get(eventKey(receipt.event)) ?? undefined);
        if (trace) {
            linked.add(trace.id);
        }
        const needsVerdict = trace && (trace.outcome === "flagged" || trace.outcome === "escalated") && !receipt.escalationReason;
        const historical = needsVerdict ? historicalDecision(getTurn(db, trace.id)?.steps ?? []) : null;
        records.push(describe(session, receipt.event, { receipt, trace, historical }));
    }
    for (const trace of traces) {
        if (!linked.has(trace.id) && !history.copied?.has(trace.id)) {
            const historical = trace.outcome === "error" || trace.outcome === "step-limit" ? null : historicalDecision(getTurn(db, trace.id)?.steps ?? []);
            records.push(describe(session, trace.event, { receipt: null, trace, historical }));
        }
    }
    return records;
}
