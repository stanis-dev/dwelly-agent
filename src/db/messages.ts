import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "./client.ts";
import { cases, messages } from "./schema.ts";
import type { Event } from "../world/schemas.ts";
import { readState, type CaseState } from "./state.ts";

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

export function fileTurnMessages(db: Db, { turnId, caseId }: { turnId: string; caseId: string }) {
    db.update(messages)
        .set({ caseId })
        .where(and(eq(messages.turnId, turnId), isNull(messages.caseId)))
        .run();
}

type SentMessage = { turnId: string; actorId: string; body: string; caseId: string | null };

export function saveSentMessage(db: Db, { turnId, actorId, body, caseId }: SentMessage) {
    db.insert(messages)
        .values({ caseId: caseId ?? caseOpenedIn(db, turnId), turnId, from: "manager", actorId, name: null, body, sentAt: new Date() })
        .run();
    if (caseId) {
        fileTurnMessages(db, { turnId, caseId });
    }
}

const involves = (held: CaseState, actorId: string) =>
    held.reporterId === actorId || held.messages.some(message => message.actorId === actorId) || held.workOrders.some(order => order.contractorId === actorId);

export function fileUnderSendersCase(db: Db, { turnId, senderId }: { turnId: string; senderId: string }) {
    const involved = readState(db).cases.filter(held => involves(held, senderId));
    if (involved.length === 1) {
        fileTurnMessages(db, { turnId, caseId: involved[0].id });
    }
}
