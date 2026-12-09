import { eq, notInArray, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { turns, worldEvents } from "./schema.ts";
import { eventText } from "../world/schemas.ts";

export function sessionEvents(db: Db, session: string) {
    return db
        .select({
            nextCursor: worldEvents.nextCursor,
            status: worldEvents.status,
            event: worldEvents.event,
            escalationReason: worldEvents.escalationReason,
            guardCategory: worldEvents.guardCategory,
            turnId: worldEvents.turnId,
            error: turns.error,
            cost: sql<number | null>`(select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step)`,
        })
        .from(worldEvents)
        .leftJoin(turns, eq(turns.id, worldEvents.turnId))
        .where(notInArray(worldEvents.status, ["empty", "duplicate"]))
        .all()
        .flatMap(({ event, escalationReason, error, ...receipt }) =>
            event
                ? [
                      {
                          ...receipt,
                          session,
                          eventId: event.id,
                          type: event.type,
                          sender: event.actor?.name ?? null,
                          occurredAt: event.occurred_at,
                          text: eventText(event),
                          reason: receipt.status === "unsupported" ? `No handler for event type "${event.type}".` : (escalationReason ?? error),
                          event,
                      },
                  ]
                : []
        );
}
