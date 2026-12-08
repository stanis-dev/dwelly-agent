import { tool } from "ai";
import { z } from "zod";
import type { World } from "../../world/client.ts";

const sameTrade = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

export const listContractors = tool({
    description:
        "Find the contractors of one trade in the desk's directory. Returns each contractor's id, name, rating and availability, highest rating first.",
    inputSchema: z.object({
        trade: z.string().min(1).describe("The trade the fault needs: one lowercase word for the person who does the work, such as plumber or electrician."),
    }),
    contextSchema: z.object({ world: z.custom<World>() }),
    execute: async ({ trade }, { context: { world } }) => {
        const { contractors } = await world.listContractors();
        const ofTrade = contractors.filter(contractor => sameTrade(contractor.trade, trade)).toSorted((one, other) => other.rating - one.rating);
        if (ofTrade.length) {
            return { contractors: ofTrade };
        }
        const trades = [...new Set(contractors.map(contractor => contractor.trade))];
        return {
            contractors: [],
            trades,
            instructions: `The directory has no ${trade}. If one of its trades can do this work, call listContractors with that trade and raise the order with one of its contractors. If none of its trades can, send nobody: tell the tenant what they can do now and whom they can call, and that the desk has no firm for this work in its directory.`,
        };
    },
});
