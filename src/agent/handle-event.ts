import type { Db } from "../db/client.ts";
import { screenMessage } from "./message-guard.ts";
import type { Model } from "../harness/model.ts";
import type { RepairDesk } from "./repair-desk.ts";
import { systemPrompt } from "./system-prompt.ts";
import type { Event } from "../world/schemas.ts";
import { traceTurn } from "../harness/trace.ts";

type HandleEventInput = {
    event: Event;
    scenarioId: string | null;
    repairDesk: RepairDesk;
    guard: Model;
};

export function handleEvent(db: Db, { event, scenarioId, repairDesk, guard }: HandleEventInput) {
    return traceTurn(db, { event, scenarioId, model: repairDesk.model, system: systemPrompt }, async turnId => {
        const verdict = await screenMessage(event.text, guard);
        if (verdict.flagged) {
            return "flagged";
        }

        repairDesk.receive(event, turnId);
        const agent = repairDesk.agentFor({ turnId, reporterId: event.actor?.id ?? null });
        const result = await agent.generate({ prompt: JSON.stringify(event, null, 2) });
        return result.finishReason === "tool-calls" ? "step-limit" : "handled";
    });
}
