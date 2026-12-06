import { tool } from "ai";
import { z } from "zod";
import type { World } from "../../world/client.ts";

export const listContractors = tool({
    description:
        "Read the contractor directory: every contractor the desk can send, each with its id, trade, rating and availability. It takes no filter and returns them all. Call it when a repair needs a contractor, and pick one whose trade fits the fault and whose availability fits the case's urgency.",
    inputSchema: z.object({}),
    contextSchema: z.object({ world: z.custom<World>() }),
    execute: (_, { context: { world } }) => world.listContractors(),
});
