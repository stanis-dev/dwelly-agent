import { generateText, isStepCount } from "ai";
import type { Db } from "../db/client.ts";
import type { Model } from "../harness/model.ts";
import { traced } from "../harness/trace.ts";
import type { World } from "../world/client.ts";
import type { Event } from "../world/schemas.ts";
import { systemPrompt } from "./system-prompt.ts";
import { createCase } from "./tools/create-case.ts";
import { listContractors } from "./tools/list-contractors.ts";
import { messageActor } from "./tools/message-actor.ts";

export type Agent = { model: Model; world: World; stateDb: Db };

export function runAgent({ model, world, stateDb }: Agent, event: Event, turnId: string) {
    return generateText({
        model: model.languageModel,
        instructions: systemPrompt,
        tools: { createCase, listContractors, messageActor },
        toolsContext: {
            createCase: { world, db: stateDb, turnId, reporterId: event.actor?.id ?? null },
            listContractors: { world },
            messageActor: { world, db: stateDb, turnId },
        },
        stopWhen: isStepCount(5),
        telemetry: traced("agent"),
        prompt: JSON.stringify(event, null, 2),
    });
}
