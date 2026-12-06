import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cases, messages } from "../db/schema.ts";
import type { Event } from "../world/schemas.ts";

const caseOpenedIn = (db: Db, turnId: string) => db.select({ id: cases.id }).from(cases).where(eq(cases.turnId, turnId)).get()?.id ?? null;

export function saveReceivedMessage(db: Db, event: Event, turnId: string) {
    if (event.type !== "message.received" || !event.actor) {
        return;
    }
    db.insert(messages)
        .values({
            caseId: null,
            turnId,
            from: event.actor.role,
            actorId: event.actor.id,
            name: event.actor.name,
            body: event.text,
            sentAt: new Date(event.occurred_at),
        })
        .run();
}

export function saveSentMessage(db: Db, { turnId, actorId, body }: { turnId: string; actorId: string; body: string }) {
    db.insert(messages)
        .values({ caseId: caseOpenedIn(db, turnId), turnId, from: "manager", actorId, name: null, body, sentAt: new Date() })
        .run();
}

export function fileTurnMessages(db: Db, { turnId, caseId }: { turnId: string; caseId: string }) {
    db.update(messages)
        .set({ caseId })
        .where(and(eq(messages.turnId, turnId), isNull(messages.caseId)))
        .run();
}
