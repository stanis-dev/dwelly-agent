import { z } from "zod";

const Urgency = z.enum(["low", "medium", "high", "emergency"]);
const CaseStatus = z.enum(["open", "in_progress", "resolved", "closed"]);

const dateTime = z.iso.datetime({ offset: true });
const Actor = z.object({ id: z.string(), role: z.string(), name: z.string() });
const EventType = z.enum(["message.received", "work_order.accepted", "work_order.declined"]);

export const guessedPayloadTextKey = "body";
export const guessedPayloadOrderKey = "work_order_id";

export const Event = z
    .object({
        id: z.string(),
        cursor: z.number().int(),
        type: z.string(),
        channel: z.enum(["email", "system"]),
        actor: Actor.nullable(),
        sim_ms: z.number().int(),
        occurred_at: dateTime,
        payload: z.record(z.string(), z.unknown()),
    })
    .transform(event => {
        const text = event.payload[guessedPayloadTextKey];
        return { ...event, text: typeof text === "string" ? text : JSON.stringify(event.payload) };
    });
export type Event = z.infer<typeof Event>;
export type KnownEvent = Event & { type: z.infer<typeof EventType> };

export function isKnownEvent(event: Event): event is KnownEvent {
    return EventType.safeParse(event.type).success;
}

export const WorldRefusal = z.object({ error: z.string(), hint: z.string().optional() });

export const EventsResponse = z.object({ events: z.array(Event), next_cursor: z.number().int() });
export type EventsResponse = z.infer<typeof EventsResponse>;

export const Case = z.object({
    id: z.uuid(),
    title: z.string(),
    description: z.string().nullable(),
    urgency: Urgency.nullable(),
    property_id: z.string().nullable(),
    status: CaseStatus,
    created_at: dateTime,
    updated_at: dateTime,
});
export type Case = z.infer<typeof Case>;

export const CaseCreate = z.object({
    title: z.string().min(1).max(300),
    urgency: Urgency,
    description: z.string().max(10_000).optional(),
    property_id: z.string().max(100).optional(),
});
export type CaseCreate = z.infer<typeof CaseCreate>;

export const CasePatch = z
    .object({
        title: z.string().min(1).max(300),
        description: z.string().max(10_000),
        urgency: Urgency,
        status: CaseStatus,
    })
    .partial()
    .refine(patch => Object.keys(patch).length > 0, "at least one field");
export type CasePatch = z.infer<typeof CasePatch>;

export const Contractor = z.object({ id: z.string(), name: z.string(), trade: z.string(), rating: z.number(), availability: z.string() });
export type Contractor = z.infer<typeof Contractor>;

export const ContractorsResponse = z.object({ contractors: z.array(Contractor) });
export type ContractorsResponse = z.infer<typeof ContractorsResponse>;

export const WorkOrder = z.object({
    id: z.uuid(),
    case_id: z.uuid(),
    contractor_id: z.string(),
    slot: z.string().nullable(),
    status: z.enum(["pending", "accepted", "declined"]),
    cost_estimate_gbp: z.number().nullable(),
    landlord_approved: z.boolean().nullable(),
    created_at: dateTime,
});
export type WorkOrder = z.infer<typeof WorkOrder>;

export const WorkOrderCreate = z.object({
    case_id: z.uuid(),
    contractor_id: z.string().min(1),
    slot: z.string().max(200).optional(),
    cost_estimate_gbp: z.number().min(0).max(1_000_000).optional(),
});
export type WorkOrderCreate = z.infer<typeof WorkOrderCreate>;

export const WorkOrderUpdate = z
    .object({
        slot: z.string().min(1).max(200),
        cost_estimate_gbp: z.number().min(0).max(1_000_000),
        landlord_approved: z.boolean(),
    })
    .partial()
    .refine(update => Object.keys(update).length > 0, "at least one field");
export type WorkOrderUpdate = z.infer<typeof WorkOrderUpdate>;

export const ActorMessage = z.object({ subject: z.string().max(300).optional(), body: z.string().min(1).max(10_000) });
export type ActorMessage = z.infer<typeof ActorMessage>;

export const ActorMessageAccepted = z.object({ status: z.literal("accepted"), note: z.string() });
