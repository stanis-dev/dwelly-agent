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
import { updateCase } from "./tools/update-case.ts";
import { updateWorkOrder } from "./tools/update-work-order.ts";

export type Agent = { model: Model; world: World; stopOnToolError?: boolean };

const withoutTurn = ({ turnId: _, ...held }: CaseState) => held;

const escalate = tool({
    description:
        "Hand this event to a person when it could belong to more than one case, or names an order that no case holds. The person takes over the whole event, so call it alone: the desk sends nothing else this turn. Say which facts the person must check.",
    inputSchema: z.object({ reason: z.string().trim().min(1).max(2000) }),
});

const tools = { createCase, updateCase, listContractors, createWorkOrder, updateWorkOrder, messageActor, escalate };

export function runAgent(db: Db, { model, world, stopOnToolError }: Agent, { event, turnId }: { event: Event; turnId: string }) {
    let escalating = false;
    const state = readState(db);
    return generateText({
        model: model.languageModel,
        instructions: systemPrompt,
        reasoning: "medium",
        tools,
        toolsContext: {
            createCase: { world, db, turnId, reporterId: event.actor?.id ?? null },
            updateCase: { world, db, turnId, event },
            listContractors: { world },
            createWorkOrder: { world, db, turnId },
            updateWorkOrder: { world, db, turnId, event },
            messageActor: { world, db, turnId, event },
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
        prompt: JSON.stringify({ cases: state.cases.map(withoutTurn), event }, null, 2),
    });
}
