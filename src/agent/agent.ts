import { generateText, isStepCount, tool } from "ai";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { readState, type CaseState } from "../db/state.ts";
import type { Model } from "../harness/model.ts";
import { traced } from "../harness/trace.ts";
import type { World } from "../world/client.ts";
import type { Event } from "../world/schemas.ts";
import { systemPrompt } from "./system-prompt.ts";
import { createCase } from "./tools/create-case.ts";
import { createWorkOrder } from "./tools/create-work-order.ts";
import { listContractors } from "./tools/list-contractors.ts";
import { messageActor } from "./tools/message-actor.ts";

export type Agent = { model: Model; world: World; stopOnToolError?: boolean };

const withoutTurn = ({ turnId: _, ...held }: CaseState) => held;

const escalate = tool({
    description: "Escalate this event to a person. Explain what you cannot safely determine and which facts the reviewer should check.",
    inputSchema: z.object({ reason: z.string().trim().min(1).max(2000) }),
});

export function runAgent(db: Db, { model, world, stopOnToolError }: Agent, { event, turnId }: { event: Event; turnId: string }) {
    let escalating = false;
    return generateText({
        model: model.languageModel,
        instructions: systemPrompt,
        tools: { createCase, listContractors, createWorkOrder, messageActor, escalate },
        toolsContext: {
            createCase: { world, db, turnId, reporterId: event.actor?.id ?? null },
            listContractors: { world },
            createWorkOrder: { world, db, turnId },
            messageActor: { world, db, turnId },
        },
        // Inspect the entire model reply before the SDK dispatches any sibling tool calls.
        onLanguageModelCallEnd: ({ content }) => {
            escalating ||= content.some(part => part.type === "tool-call" && part.toolName === "escalate");
        },
        toolApproval: ({ toolCall }) => (escalating && toolCall.toolName !== "escalate" ? "denied" : "not-applicable"),
        stopWhen: [
            () => escalating,
            isStepCount(8),
            ({ steps }) => stopOnToolError === true && steps.some(step => step.content.some(part => part.type === "tool-error")),
        ],
        telemetry: traced("agent"),
        prompt: JSON.stringify({ cases: readState(db).cases.map(withoutTurn), event }, null, 2),
    });
}
