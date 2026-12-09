import type { Db } from "../db/client.ts";
import { screenMessage, type MessageVerdict } from "./message-guard.ts";
import type { Model } from "../harness/model.ts";
import { runAgent, type Agent } from "./agent.ts";
import { fileUnderSendersCase, saveReceivedMessage } from "../db/messages.ts";
import { applyOrderDecision } from "./order-decision.ts";
import { systemPrompt } from "./system-prompt.ts";
import type { Event } from "../world/schemas.ts";
import { traceTurn } from "../harness/trace.ts";

type EscalationDecision =
    | { status: "escalated"; escalationReason: string; turnId: string }
    | { status: "flagged"; escalationReason: string; guardCategory: MessageVerdict["category"]; turnId: string };

type HandleEventInput = {
    event: Event;
    scenarioId: string | null;
    agent: Agent;
    guard: Model;
    recordEscalation?: (decision: EscalationDecision) => void;
};

async function respond(db: Db, { event, agent, recordEscalation }: Omit<HandleEventInput, "scenarioId" | "guard">, turnId: string) {
    await applyOrderDecision(db, agent.world, { event, turnId });
    const result = await runAgent(db, agent, { event, turnId });
    for (const call of result.toolCalls) {
        if (call.toolName === "escalate") {
            const escalationReason = call.dynamic
                ? "The agent escalated this event without a valid reason. Inspect its proposed actions."
                : call.input.reason;
            recordEscalation?.({ status: "escalated", escalationReason, turnId });
            return "escalated";
        }
    }
    const failure = result.content.find(part => part.type === "tool-error");
    if (failure) {
        throw new Error(`${failure.toolName} failed: ${String(failure.error)}`);
    }
    if (result.finishReason !== "stop" && result.finishReason !== "tool-calls") {
        throw new Error(`Agent stopped with ${result.finishReason}.`);
    }
    return result.finishReason === "tool-calls" ? "step-limit" : "handled";
}

export function handleEvent(db: Db, { event, scenarioId, agent, guard, recordEscalation }: HandleEventInput) {
    return traceTurn(db, { event, scenarioId, model: agent.model.id, system: systemPrompt }, async turnId => {
        const verdict = await screenMessage(JSON.stringify(event), guard);
        if (verdict.flagged) {
            recordEscalation?.({ status: "flagged", escalationReason: verdict.reason, guardCategory: verdict.category, turnId });
            return "flagged";
        }

        saveReceivedMessage(db, event, turnId);
        const fileUnderSender = () => event.actor && fileUnderSendersCase(db, { turnId, senderId: event.actor.id });
        try {
            const outcome = await respond(db, { event, agent, recordEscalation }, turnId);
            if (outcome !== "escalated") {
                fileUnderSender();
            }
            return outcome;
        } catch (error) {
            fileUnderSender();
            throw error;
        }
    });
}
