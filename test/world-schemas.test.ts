import { describe, expect, it } from "vitest";
import { Case, CaseCreate, CasePatch, Event, EventsResponse, isKnownEvent } from "../src/world/schemas.ts";

const message = {
    id: "evt_42",
    cursor: 42,
    type: "message.received",
    channel: "email",
    actor: { id: "act_tenant_1", role: "tenant", name: "Emma Clarke" },
    sim_ms: 1200,
    occurred_at: "2026-12-09T13:01:00Z",
    payload: { body: "Please help - water is POURING through my bathroom ceiling right now." },
};

describe("Event", () => {
    it("takes a message event, knows its type and lifts the message text out of the payload", () => {
        const event = Event.parse(message);
        expect(event).toEqual({ ...message, text: message.payload.body });
        expect(isKnownEvent(event)).toBe(true);
    });

    it("falls back to the whole payload as text when it has no body", () => {
        const payload = { work_order_id: "wo_7", reason: "Fully booked this week" };
        expect(Event.parse({ ...message, type: "work_order.declined", payload }).text).toBe(JSON.stringify(payload));
    });

    it("takes a type it does not know, and says so", () => {
        const event = Event.parse({ ...message, type: "case.updated", channel: "system", actor: null });
        expect(isKnownEvent(event)).toBe(false);
    });

    it("refuses a channel the spec does not have and a missing payload", () => {
        expect(Event.safeParse({ ...message, channel: "sms" }).success).toBe(false);
        const { payload: _, ...noPayload } = message;
        expect(Event.safeParse(noPayload).success).toBe(false);
    });

    it("takes an empty poll", () => {
        expect(EventsResponse.parse({ events: [], next_cursor: 42 })).toEqual({ events: [], next_cursor: 42 });
    });
});

const returned = {
    id: "3f6c2a9e-8b1d-4c7a-9e2f-5a4b3c2d1e0f",
    title: "Water pouring through bathroom ceiling",
    description: null,
    urgency: "emergency",
    property_id: "prop_04",
    status: "open",
    created_at: "2026-12-09T13:02:00Z",
    updated_at: "2026-12-09T13:02:00.512+00:00",
};

describe("Case", () => {
    it("takes a case as the world returns it", () => {
        expect(Case.parse(returned)).toEqual(returned);
    });

    it("takes null urgency and property", () => {
        expect(Case.safeParse({ ...returned, urgency: null, property_id: null }).success).toBe(true);
    });

    it("refuses an urgency off the scale and a status the world does not have", () => {
        expect(Case.safeParse({ ...returned, urgency: "critical" }).success).toBe(false);
        expect(Case.safeParse({ ...returned, status: "pending" }).success).toBe(false);
    });
});

describe("CaseCreate", () => {
    it("needs a title and an urgency", () => {
        expect(CaseCreate.safeParse({ title: "Boiler out", urgency: "high" }).success).toBe(true);
        expect(CaseCreate.safeParse({ title: "Boiler out" }).success).toBe(false);
        expect(CaseCreate.safeParse({ title: "", urgency: "high" }).success).toBe(false);
    });

    it("keeps to the spec's lengths", () => {
        expect(CaseCreate.safeParse({ title: "x".repeat(301), urgency: "low" }).success).toBe(false);
        expect(CaseCreate.safeParse({ title: "x", urgency: "low", property_id: "p".repeat(101) }).success).toBe(false);
    });
});

describe("CasePatch", () => {
    it("needs at least one field", () => {
        expect(CasePatch.safeParse({}).success).toBe(false);
        expect(CasePatch.safeParse({ status: "in_progress" }).success).toBe(true);
    });
});
