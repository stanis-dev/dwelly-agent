import type { LanguageModelUsage } from "ai";
import type { Step } from "../src/db/schema.ts";
import type { Turn } from "../src/evals/scenarios.ts";
import { Event } from "../src/world/schemas.ts";

type Sender = { id: string; role: string; name: string };

export const tenantEmail = (body: string, sender: string): Event => emailFrom(body, { id: "act_tenant_1", role: "tenant", name: sender });

export const emailFrom = (body: string, actor: Sender): Event =>
    Event.parse({
        id: "evt_42",
        cursor: 42,
        type: "message.received",
        channel: "email",
        actor,
        sim_ms: 1200,
        occurred_at: "2026-12-09T13:01:00Z",
        payload: { body },
    });

export const usage = (inputTokens: number, cacheReadTokens: number, outputTokens: number): LanguageModelUsage => ({
    inputTokens,
    inputTokenDetails: { noCacheTokens: inputTokens - cacheReadTokens, cacheReadTokens, cacheWriteTokens: 0 },
    outputTokens,
    outputTokenDetails: { textTokens: outputTokens, reasoningTokens: 0 },
    totalTokens: inputTokens + outputTokens,
});

export const turnWith = (...steps: Step[]): Turn => ({
    id: "turn-1",
    event: tenantEmail("Hello", "Emma Clarke"),
    scenarioId: null,
    model: "gpt-6-luna",
    promptVersion: "00000000",
    startedAt: new Date("2026-12-09T13:00:00Z"),
    endedAt: null,
    outcome: null,
    error: null,
    steps,
});

export const leakReport = {
    title: "Water pouring through bathroom ceiling",
    description: "Water is coming through the bathroom ceiling around the light fitting.",
    rationale: "Water is coming in at a light fitting right now.",
    urgency: "emergency",
};
