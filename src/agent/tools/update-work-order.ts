import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { saveUpdatedWorkOrder, storedOrder } from "../../db/work-orders.ts";
import type { World } from "../../world/client.ts";
import { WorkOrder, WorkOrderUpdate, type Event } from "../../world/schemas.ts";

const fields = WorkOrderUpdate.shape;

const orderUpdate = z
    .object({
        work_order_id: WorkOrder.shape.id.describe("The id of the order, from the case's work orders."),
        slot: fields.slot.describe(
            'The visit time the tenant accepted or the contractor booked, as a weekday, date and hours that still read right next week, such as "Friday 9 May, 2pm to 4pm". Turn "tomorrow" or "Thursday" into its date, counting from when the event happened.'
        ),
        cost_estimate_gbp: fields.cost_estimate_gbp.describe("The contractor's quoted price in pounds."),
        landlord_approved: fields.landlord_approved.describe("true once the landlord has approved the quoted price."),
    })
    .refine(({ work_order_id: _, ...change }) => Object.keys(change).length > 0, "Pass a field to change.");

type OrderUpdate = z.infer<typeof orderUpdate>;
type OrderChange = Omit<OrderUpdate, "work_order_id">;

type StoredOrder = NonNullable<ReturnType<typeof storedOrder>>;

const changes = (update: OrderUpdate, held: StoredOrder): OrderChange => ({
    ...(update.slot === undefined || update.slot === held.slot ? {} : { slot: update.slot }),
    ...(update.cost_estimate_gbp === undefined || update.cost_estimate_gbp === held.costEstimateGbp ? {} : { cost_estimate_gbp: update.cost_estimate_gbp }),
    ...(update.landlord_approved === undefined || update.landlord_approved === held.landlordApproved ? {} : { landlord_approved: update.landlord_approved }),
});

function refusal({ slot, cost_estimate_gbp, landlord_approved }: OrderChange, { held, event }: { held: StoredOrder; event: Event }) {
    const fromContractor = event.actor?.id === held.contractorId;
    if (landlord_approved !== undefined && event.actor?.role !== "landlord") {
        return "Only the landlord approves a price. Leave landlord_approved as it is until the landlord's own message says yes.";
    }
    if (cost_estimate_gbp !== undefined && !fromContractor) {
        return `Only ${held.contractorId} quotes a price for this order. Leave cost_estimate_gbp as it is until their own message gives one.`;
    }
    if (slot !== undefined && !fromContractor && event.actor?.role !== "tenant") {
        return `A visit time is settled when the tenant accepts it or ${held.contractorId} books it. Leave the slot as it is until one of their own messages does.`;
    }
    return null;
}

export const updateWorkOrder = tool({
    description:
        "Write down on a work order what the people on its case agreed: the visit time the tenant accepted, the price the contractor quoted, or the landlord's yes to that price. Pass only the fields that changed. The order tells nobody: send the contractor or the tenant a message yourself when they need to know. Returns the order as it now stands.",
    inputSchema: orderUpdate,
    contextSchema: z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string(), event: z.custom<Event>() }),
    execute: async (update, { context: { world, db, turnId, event } }) => {
        const held = storedOrder(db, update.work_order_id);
        if (!held) {
            return { updated: null, instructions: `The desk holds no order ${update.work_order_id}. Pass an order's id from the case's work orders.` };
        }
        const change = changes(update, held);
        if (Object.keys(change).length === 0) {
            return { updated: null, instructions: "The order already holds these values, so nothing changed." };
        }
        const instructions = refusal(change, { held, event });
        if (instructions) {
            return { updated: null, instructions };
        }
        const updated = await world.updateWorkOrder(update.work_order_id, change);
        saveUpdatedWorkOrder(db, updated, turnId);
        return updated;
    },
});
