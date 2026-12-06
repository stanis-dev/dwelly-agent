import { z } from "zod";

export const Urgency = z.enum(["low", "medium", "high", "emergency"]);
export type Urgency = z.infer<typeof Urgency>;

export const CaseStatus = z.enum(["open", "in_progress", "resolved", "closed"]);
export type CaseStatus = z.infer<typeof CaseStatus>;

const dateTime = z.iso.datetime({ offset: true });

export const Actor = z.object({ id: z.string(), role: z.string(), name: z.string() });
export type Actor = z.infer<typeof Actor>;

export const EventType = z.enum(["message.received", "work_order.accepted", "work_order.declined"]);
export type EventType = z.infer<typeof EventType>;

export const guessedPayloadTextKey = "body";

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
export type KnownEvent = Event & { type: EventType };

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
