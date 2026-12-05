import type { Event } from "../src/world/schemas.ts";

export const tenantEmail = (body: string, sender = "Emma Clarke"): Event => ({
    id: "evt_42",
    cursor: 42,
    type: "message.received",
    channel: "email",
    actor: { id: "act_tenant_1", role: "tenant", name: sender },
    sim_ms: 1200,
    occurred_at: "2026-12-09T13:01:00Z",
    payload: { body },
});
