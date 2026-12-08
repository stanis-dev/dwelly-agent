import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { saveUpdatedCase, storedCase } from "../../db/cases.ts";
import type { World } from "../../world/client.ts";
import { Case, CasePatch, type Event } from "../../world/schemas.ts";
import { urgencyScale } from "./create-case.ts";

const fields = CasePatch.shape;
const urgencies = fields.urgency.unwrap().options;

const statuses = [
    "resolved: the fault is put right, or the desk has settled that it needs no work.",
    "closed: the case ends with no repair by the desk, because the report is outside repairs or someone outside the desk owns the repair.",
].join(" ");

const caseUpdate = z
    .object({
        case_id: Case.shape.id.describe("The id of the case, from cases."),
        urgency: fields.urgency.describe(`A higher urgency, when a new fact makes the fault worse. ${urgencyScale}`),
        rationale: z.string().min(1).max(500).optional().describe("With a new urgency: the one fact that decides it, in a short sentence."),
        status: z.enum(["resolved", "closed"]).optional().describe(`How the case ends. ${statuses}`),
    })
    .refine(({ urgency, rationale }) => (urgency === undefined) === (rationale === undefined), "Pass urgency and rationale together.")
    .refine(({ urgency, status }) => urgency !== undefined || status !== undefined, "Pass a new urgency or a new status.");

type CaseUpdate = z.infer<typeof caseUpdate>;

function refusal({ case_id, urgency, status }: CaseUpdate, { db, event }: { db: Db; event: Event }) {
    const held = storedCase(db, case_id);
    if (!held) {
        return `The desk holds no case ${case_id}. Pass a case's id from cases.`;
    }
    if (urgency && held.urgency && urgencies.indexOf(urgency) <= urgencies.indexOf(held.urgency)) {
        return `The case is already ${held.urgency}. Raise the urgency only above it, when a new fact makes the fault worse.`;
    }
    if (status && event.actor?.role !== "tenant") {
        return "A case ends only on a tenant's message. Keep the case's status for now.";
    }
    return null;
}

export const updateCase = tool({
    description:
        "Raise a case's urgency, or end the case, in the company's records. Pass only what changed. It tells nobody: message the tenant, landlord or contractor yourself when they need to know. Returns the case as it now stands.",
    inputSchema: caseUpdate,
    contextSchema: z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string(), event: z.custom<Event>() }),
    execute: async (update, { context: { world, db, turnId, event } }) => {
        const instructions = refusal(update, { db, event });
        if (instructions) {
            return { updated: null, instructions };
        }
        const { case_id, rationale, ...patch } = update;
        const updated = await world.updateCase(case_id, patch);
        saveUpdatedCase(db, updated, { turnId, rationale: rationale ?? null });
        return updated;
    },
});
