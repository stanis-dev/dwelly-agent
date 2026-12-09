import { asc, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import type { Db } from "./client.ts";
import { cases, messages, workOrders, worldEvents } from "./schema.ts";
import { guessedPayloadOrderKey, type Event } from "../world/schemas.ts";

type StoredCase = typeof cases.$inferSelect;

const withThread = (db: Db, held: StoredCase) =>
    Object.assign(held, {
        messages: db
            .select({ ...getTableColumns(messages), cursor: worldEvents.nextCursor })
            .from(messages)
            .leftJoin(worldEvents, eq(worldEvents.turnId, messages.turnId))
            .where(eq(messages.caseId, held.id))
            .orderBy(asc(messages.id))
            .all(),
        workOrders: db.select().from(workOrders).where(eq(workOrders.caseId, held.id)).orderBy(asc(workOrders.createdAt)).all(),
    });

export const sessionCases = (db: Db) =>
    db
        .select()
        .from(cases)
        .orderBy(desc(cases.createdAt))
        .all()
        .map(held => withThread(db, held));

export function turnCases(db: Db, { turnId, event }: { turnId: string; event: Event }) {
    const orderId = event.payload[guessedPayloadOrderKey];
    const touched = [
        ...db.select({ id: messages.caseId }).from(messages).where(eq(messages.turnId, turnId)).all(),
        ...db.select({ id: cases.id }).from(cases).where(eq(cases.turnId, turnId)).all(),
        ...(typeof orderId === "string" ? db.select({ id: workOrders.caseId }).from(workOrders).where(eq(workOrders.id, orderId)).all() : []),
    ].flatMap(({ id }) => (id ? [id] : []));
    return db
        .select()
        .from(cases)
        .where(inArray(cases.id, touched))
        .orderBy(asc(cases.createdAt))
        .all()
        .map(held => withThread(db, held));
}
