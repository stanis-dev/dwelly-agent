import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { caseOrders, saveRaisedWorkOrder } from "../../db/work-orders.ts";
import type { World } from "../../world/client.ts";
import { WorkOrderCreate } from "../../world/schemas.ts";

export const createWorkOrder = tool({
    description:
        "Raise a work order that asks one contractor to take a case's repair. The order itself reaches the contractor. It starts as pending, and the contractor's yes or no arrives later as an event. Returns the order with its id.",
    inputSchema: z.object({
        case_id: WorkOrderCreate.shape.case_id.describe("The id of the case the repair belongs to, from cases or as createCase returned it."),
        contractor_id: WorkOrderCreate.shape.contractor_id.describe("The id of the contractor you picked, as listContractors returned it."),
    }),
    contextSchema: z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string() }),
    execute: async (order, { context: { world, db, turnId } }) => {
        const held = caseOrders(db, order.case_id);
        const live = held.find(placed => placed.status !== "declined");
        if (live) {
            return {
                raised: null,
                instructions: `The case already holds order ${live.id} with ${live.contractorId}, and that contractor has not declined it. Keep that order. Tell the tenant that this contractor is asked, or when they come.`,
            };
        }
        if (held.some(placed => placed.contractorId === order.contractor_id)) {
            return { raised: null, instructions: `${order.contractor_id} declined this case. Raise the order with another contractor of that trade.` };
        }
        const raised = await world.createWorkOrder(order);
        saveRaisedWorkOrder(db, raised, turnId);
        return raised;
    },
});
