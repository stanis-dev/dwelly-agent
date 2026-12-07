import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import type { World } from "../../world/client.ts";
import { CaseCreate } from "../../world/schemas.ts";
import { saveOpenedCase } from "../../db/cases.ts";

const urgencyScale = [
    "emergency: harm to people or the building is happening now and nothing has stopped it, such as water coming in near electrics or a smell of gas.",
    "high: the danger is held for now, or the home is unsafe or unusable until someone comes, such as a suspect circuit the tenant has switched off, no heating in freezing weather, a ground-floor window that will not lock, or water that has reached another flat.",
    "medium: a contractor must come on a routine visit. Something has stopped working, leaks a little or is getting worse, the tenant cannot put it right, and the home stays safe and usable meanwhile.",
    "low: no contractor is needed yet. Cosmetic marks, a fault whose likely cause the tenant can put right with guidance, such as air trapped in one radiator, or a matter outside repairs such as neighbour noise.",
].join(" ");

const caseInput = z.object({
    title: CaseCreate.shape.title.describe(
        "The problem and where it is, in a few plain words, like the archive's titles: 'Water pouring through bathroom ceiling', 'Boiler dead, no heating or hot water'. No urgency words, no ids."
    ),
    description: CaseCreate.shape.description.unwrap().describe("What the tenant reported, in a few sentences. The landlord reads it."),
    rationale: z
        .string()
        .min(1)
        .max(500)
        .describe("The one fact in the message that decides the urgency, in a short sentence. Settle it before you pick the urgency."),
    urgency: CaseCreate.shape.urgency.describe(urgencyScale),
    property_id: CaseCreate.shape.property_id.describe("Only when the tenant's message gives it. Leave it out otherwise."),
});

const caseContext = z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string(), reporterId: z.string().nullable() });

export const createCase = tool({
    description:
        "Open a maintenance case for a repair a tenant reported. Opening it tells the landlord; it reaches no contractor. Every call opens a new case, so call it once per problem. Returns the case with its id.",
    inputSchema: caseInput,
    contextSchema: caseContext,
    execute: async ({ rationale, ...report }, { context: { world, db, ...opening } }) => {
        const opened = await world.createCase({ ...report, description: `${report.description}\n\nUrgency ${report.urgency}: ${rationale}` });
        saveOpenedCase(db, opened, { ...opening, rationale });
        return opened;
    },
});
