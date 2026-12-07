import type { Db } from "./client.ts";
import { workOrders } from "./schema.ts";
import type { WorkOrder } from "../world/schemas.ts";
import { fileTurnMessages } from "./messages.ts";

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
