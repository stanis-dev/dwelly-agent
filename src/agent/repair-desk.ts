import { isStepCount, ToolLoopAgent } from "ai";
import type { Db } from "../db/client.ts";
import type { Model } from "../harness/model.ts";
import { traced } from "../harness/trace.ts";
import type { World } from "../world/client.ts";
import type { Event } from "../world/schemas.ts";
import type { CaseOpening } from "./cases.ts";
import { saveReceivedMessage } from "./messages.ts";
import { systemPrompt } from "./system-prompt.ts";
import { createCase } from "./tools/create-case.ts";
import { listContractors } from "./tools/list-contractors.ts";
import { messageActor } from "./tools/message-actor.ts";

export function createRepairDesk(model: Model, world: World, db: Db) {
    const agentFor = (opening: CaseOpening) =>
        new ToolLoopAgent({
            model: model.languageModel,
            instructions: systemPrompt,
            tools: { createCase, listContractors, messageActor },
            toolsContext: {
                createCase: { world, db, ...opening },
                listContractors: { world },
                messageActor: { world, db, turnId: opening.turnId },
            },
            stopWhen: isStepCount(5),
            telemetry: traced("repair-desk"),
        });
    const receive = (event: Event, turnId: string) => saveReceivedMessage(db, event, turnId);
    return { model: model.id, agentFor, receive };
}

export type RepairDesk = ReturnType<typeof createRepairDesk>;
