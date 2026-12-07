import type { Db } from "../db/client.ts";
import { screenMessage } from "./message-guard.ts";
import type { Model } from "../harness/model.ts";
import { runAgent, type Agent } from "./agent.ts";
import { saveReceivedMessage } from "../db/messages.ts";
import { systemPrompt } from "./system-prompt.ts";
import type { Event } from "../world/schemas.ts";
import { traceTurn } from "../harness/trace.ts";

type HandleEventInput = {
    event: Event;
    scenarioId: string | null;
    agent: Agent;
    guard: Model;
};

export function handleEvent(db: Db, { event, scenarioId, agent, guard }: HandleEventInput) {
    return traceTurn(db, { event, scenarioId, model: agent.model.id, system: systemPrompt }, async turnId => {
        const verdict = await screenMessage(event.text, guard);
        if (verdict.flagged) {
            return "flagged";
        }

        saveReceivedMessage(agent.stateDb, event, turnId);
        const result = await runAgent(agent, event, turnId);
        return result.finishReason === "tool-calls" ? "step-limit" : "handled";
    });
}
