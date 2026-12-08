import { and, desc, eq, sql } from "drizzle-orm";
import { handleEvent } from "../agent/handle-event.ts";
import type { Db } from "../db/client.ts";
import { worldEvents } from "../db/schema.ts";
import { getTurn } from "../db/turns.ts";
import type { Model } from "../harness/model.ts";
import type { LiveWorld } from "./client.ts";
import { isKnownEvent, type Event } from "./schemas.ts";

type Intake = { world: LiveWorld; model: Model; guard: Model };

function receiptStatus(db: Db, event: Event | null) {
    if (!event) {
        return "empty";
    }
    if (db.select({ cursor: worldEvents.nextCursor }).from(worldEvents).where(sql`json_extract(${worldEvents.event}, '$.id') = ${event.id}`).get()) {
        return "duplicate";
    }
    return isKnownEvent(event) ? "started" : "unsupported";
}

export function skipStartedEvent(db: Db, nextCursor: number) {
    const skipped = db
        .update(worldEvents)
        .set({ status: "skipped" })
        .where(and(eq(worldEvents.nextCursor, nextCursor), eq(worldEvents.status, "started")))
        .run();
    if (!skipped.changes) {
        throw new Error(`No unfinished event at next_cursor ${nextCursor}.`);
    }
}

export async function pollOnce(db: Db, { world, model, guard }: Intake) {
    const last = db.select().from(worldEvents).orderBy(desc(worldEvents.nextCursor)).limit(1).get();
    if (last?.status === "started") {
        throw new Error(`Event ${last.event?.id} is unfinished at next_cursor ${last.nextCursor}. Review its trace before --skip.`);
    }
    const after = last?.nextCursor ?? null;
    const { event, nextCursor } = await world.pollEvent(after);
    if (!event && after !== null) {
        return { status: "empty", nextCursor };
    }

    const status = receiptStatus(db, event);
    db.insert(worldEvents).values({ event, nextCursor, status }).run();
    if (!event || status !== "started") {
        return { status, nextCursor, eventId: event?.id, type: event?.type };
    }
    const receipt = eq(worldEvents.nextCursor, nextCursor);
    const turnId = await handleEvent(db, {
        event,
        scenarioId: null,
        agent: { model, world, stopOnToolError: true },
        guard,
        recordEscalation(decision) {
            db.update(worldEvents).set(decision).where(receipt).run();
        },
    });
    const turn = getTurn(db, turnId);
    if (turn?.outcome !== "handled" && turn?.outcome !== "flagged" && turn?.outcome !== "escalated") {
        db.update(worldEvents).set({ turnId }).where(receipt).run();
        throw new Error(`Event ${event.id} stopped at next_cursor ${nextCursor}, turn ${turnId} (${turn?.outcome}). Review its trace before --skip.`);
    }
    if (turn.outcome === "handled") {
        db.update(worldEvents).set({ status: turn.outcome, turnId }).where(receipt).run();
    }
    return { status: turn.outcome, nextCursor, eventId: event.id, type: event.type, turnId };
}
