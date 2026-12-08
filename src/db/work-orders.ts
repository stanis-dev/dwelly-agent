import { eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { workOrders } from "./schema.ts";
import { guessedPayloadOrderKey, type Event, type WorkOrder } from "../world/schemas.ts";
import { fileTurnMessages } from "./messages.ts";

export const storedOrder = (db: Db, orderId: string) => db.select().from(workOrders).where(eq(workOrders.id, orderId)).get() ?? null;

export const caseOrders = (db: Db, caseId: string) => db.select().from(workOrders).where(eq(workOrders.caseId, caseId)).all();

export function saveRaisedWorkOrder(db: Db, raised: WorkOrder, turnId: string) {
    db.insert(workOrders)
        .values({
            id: raised.id,
            caseId: raised.case_id,
            contractorId: raised.contractor_id,
            slot: raised.slot,
            status: raised.status,
            costEstimateGbp: raised.cost_estimate_gbp,
            landlordApproved: raised.landlord_approved ?? false,
            createdAt: new Date(raised.created_at),
        })
        .run();
    fileTurnMessages(db, { turnId, caseId: raised.case_id });
}

export function saveUpdatedWorkOrder(db: Db, updated: WorkOrder, turnId: string) {
    db.update(workOrders)
        .set({
            slot: updated.slot,
            status: updated.status,
            costEstimateGbp: updated.cost_estimate_gbp,
            landlordApproved: updated.landlord_approved ?? false,
        })
        .where(eq(workOrders.id, updated.id))
        .run();
    fileTurnMessages(db, { turnId, caseId: updated.case_id });
}

const decidedStatus = new Map<string, "accepted" | "declined">([
    ["work_order.accepted", "accepted"],
    ["work_order.declined", "declined"],
]);

export function saveOrderDecision(db: Db, event: Event) {
    const status = decidedStatus.get(event.type);
    const orderId = event.payload[guessedPayloadOrderKey];
    if (!status || typeof orderId !== "string") {
        return null;
    }
    return db.update(workOrders).set({ status }).where(eq(workOrders.id, orderId)).returning().all().at(0) ?? null;
}
