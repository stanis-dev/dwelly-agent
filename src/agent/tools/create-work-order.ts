import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { saveRaisedWorkOrder } from "../../db/work-orders.ts";
import type { World } from "../../world/client.ts";
import { WorkOrderCreate } from "../../world/schemas.ts";

export const createWorkOrder = tool({
    description:
        "Raise a work order that asks one contractor to take a case's repair. Raising it is how the desk engages the contractor: no message to them is needed. The order starts as pending, and the contractor's yes or no arrives later as its own event. Returns the order with its id.",
    inputSchema: z.object({
        case_id: WorkOrderCreate.shape.case_id.describe("The id of the case the repair belongs to, from cases or as createCase returned it."),
        contractor_id: WorkOrderCreate.shape.contractor_id.describe("The id of the contractor you picked, as listContractors returned it."),
    }),
    contextSchema: z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string() }),
    execute: async (order, { context: { world, db, turnId } }) => {
        const raised = await world.createWorkOrder(order);
        saveRaisedWorkOrder(db, raised, turnId);
        return raised;
    },
});
