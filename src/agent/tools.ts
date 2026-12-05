import { tool } from "ai";
import { z } from "zod";
import type { World } from "../world/client.ts";
import { CaseCreate } from "../world/schemas.ts";

const tenants: Record<string, { name: string; address: string; rent: string; leaseEnds: string }> = {
    "ana@example.com": {
        name: "Ana López",
        address: "Calle Colón 12, 3B, Valencia",
        rent: "EUR 950 a month, due on the 1st",
        leaseEnds: "2027-08-31",
    },
};

const caseInput = CaseCreate.extend({
    title: CaseCreate.shape.title.describe(
        "The problem and where it is, in a few plain words, like the archive's titles: 'Water pouring through bathroom ceiling', 'Boiler dead, no heating or hot water'. No urgency words, no ids."
    ),
    urgency: CaseCreate.shape.urgency.describe(
        "emergency: danger to people or the building right now, such as water near electrics or a gas smell. high: the home is unsafe or unusable, such as no heating, no lock or electrics tripping. medium: something broken that the tenant can live with for days. low: cosmetic or out of scope."
    ),
    description: CaseCreate.shape.description.describe(
        "What the tenant reported, in a few sentences, then one sentence on why the case has this urgency. The landlord reads it."
    ),
    property_id: CaseCreate.shape.property_id.describe("Only when the tenant's message gives it. Leave it out otherwise."),
});

export function makeTools(world: World) {
    return {
        lookupTenant: tool({
            description:
                "Find a tenant by email. Returns their name, address, rent and lease end date, or null when no tenant has that email.",
            inputSchema: z.object({ email: z.email() }),
            execute: async ({ email }) => tenants[email.toLowerCase()] ?? null,
        }),
        createCase: tool({
            description:
                "Open a maintenance case for a repair a tenant reported. Opening it tells the landlord; it reaches no contractor. Every call opens a new case, so call it once per problem. Returns the case with its id.",
            inputSchema: caseInput,
            execute: async input => world.createCase(input),
        }),
    };
}
