import { tool } from "ai";
import { z } from "zod";
import type { World } from "../../world/client.ts";

const sameTrade = (one: string, other: string) => one.trim().toLowerCase() === other.trim().toLowerCase();

export const listContractors = tool({
    description:
        "Find the contractors of one trade in the desk's directory. Returns each with its id, name, rating and availability, so you can pick one whose availability fits the case's urgency. When no contractor has that trade, the result lists the trades the directory does hold: if one of them fits the fault, call again with that trade.",
    inputSchema: z.object({
        trade: z.string().min(1).describe("The trade the fault needs: one lowercase word for the person who does the work, such as plumber or electrician."),
    }),
    contextSchema: z.object({ world: z.custom<World>() }),
    execute: async ({ trade }, { context: { world } }) => {
        const { contractors } = await world.listContractors();
        const ofTrade = contractors.filter(contractor => sameTrade(contractor.trade, trade));
        if (ofTrade.length) {
            return { contractors: ofTrade };
        }
        return {
            contractors: [],
            trades: [...new Set(contractors.map(contractor => contractor.trade))],
            hint: `No contractor in the directory has the trade "${trade}". If one of the listed trades fits the fault, call listContractors again with that trade.`,
        };
    },
});
