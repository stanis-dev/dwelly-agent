import { tool } from "ai";
import { z } from "zod";

// Dummy data until tenants live in the database.
const tenants: Record<string, { name: string; address: string; rent: string; leaseEnds: string }> =
    {
        "ana@example.com": {
            name: "Ana López",
            address: "Calle Colón 12, 3B, Valencia",
            rent: "EUR 950 a month, due on the 1st",
            leaseEnds: "2027-08-31",
        },
    };

export const tools = {
    lookupTenant: tool({
        description:
            "Find a tenant by email. Returns their name, address, rent and lease end date, or null when no tenant has that email.",
        inputSchema: z.object({ email: z.email() }),
        execute: async ({ email }) => tenants[email.toLowerCase()] ?? null,
    }),
};
