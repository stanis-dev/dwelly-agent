import { isStepCount, ToolLoopAgent } from "ai";
import type { Model } from "../harness/model.ts";
import { traced } from "../harness/trace.ts";
import type { World } from "../world/client.ts";
import { systemPrompt } from "./system-prompt.ts";
import { createCase } from "./tools/create-case.ts";

export function createRepairDesk(model: Model, world: World) {
    const agent = new ToolLoopAgent({
        model: model.languageModel,
        instructions: systemPrompt,
        tools: { createCase },
        toolsContext: { createCase: { world } },
        stopWhen: isStepCount(5),
        telemetry: traced("repair-desk"),
    });
    return { model: model.id, agent };
}

export type RepairDesk = ReturnType<typeof createRepairDesk>;
