import { tool } from "ai";
import { z } from "zod";
import type { World } from "../../world/client.ts";
import { CaseCreate } from "../../world/schemas.ts";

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
    property_id: CaseCreate.shape.property_id.describe(
        "Only when the tenant's message gives it. Leave it out otherwise."
    ),
});

const worldContext = z.object({ world: z.custom<World>() });

export const createCase = tool({
    description:
        "Open a maintenance case for a repair a tenant reported. Opening it tells the landlord; it reaches no contractor. Every call opens a new case, so call it once per problem. Returns the case with its id.",
    inputSchema: caseInput,
    contextSchema: worldContext,
    execute: async (input, { context }) => context.world.createCase(input),
});
