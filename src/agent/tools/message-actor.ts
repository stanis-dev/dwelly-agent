import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import type { World } from "../../world/client.ts";
import { ActorMessage } from "../../world/schemas.ts";
import { holdsCase } from "../../db/cases.ts";
import { saveSentMessage } from "../../db/messages.ts";

const messageInput = z.object({
    actor_id: z
        .string()
        .min(1)
        .describe("The id of the actor who reads the message: actor.id on an event they sent, actorId on a message in a case, or a contractor's id."),
    case_id: z.uuid().nullable().describe("The id of the case the message is about, from cases or as createCase returned it. null when it concerns no case."),
    body: ActorMessage.shape.body.describe("The whole email in plain text, opening with the reader's first name."),
});

const messageContext = z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string() });

export const messageActor = tool({
    description:
        "Send an email to a tenant, the landlord or a contractor. The reader sees this message and nothing else you write. Returns once the world has accepted it; a reply arrives later as a new event.",
    inputSchema: messageInput,
    contextSchema: messageContext,
    execute: async ({ actor_id, case_id, body }, { context: { world, db, turnId } }) => {
        if (case_id && !holdsCase(db, case_id)) {
            throw new Error(`The desk holds no case ${case_id}. Pass a case's id from cases, or null.`);
        }
        const accepted = await world.messageActor(actor_id, { body });
        saveSentMessage(db, { turnId, actorId: actor_id, body, caseId: case_id });
        return accepted;
    },
});
