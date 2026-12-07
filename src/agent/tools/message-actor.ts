import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import type { World } from "../../world/client.ts";
import { ActorMessage } from "../../world/schemas.ts";
import { saveSentMessage } from "../../db/messages.ts";

const messageInput = z.object({
    actor_id: z.string().min(1).describe("The id of the actor who reads the message. A tenant's id is actor.id on the event they sent."),
    body: ActorMessage.shape.body.describe("The whole email in plain text, opening with the reader's first name."),
});

const messageContext = z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string() });

export const messageActor = tool({
    description:
        "Send an email to a tenant, the landlord or a contractor. The reader sees this message and nothing else you write. Returns once the world has accepted it; a reply arrives later as a new event.",
    inputSchema: messageInput,
    contextSchema: messageContext,
    execute: async ({ actor_id, body }, { context: { world, db, turnId } }) => {
        const accepted = await world.messageActor(actor_id, { body });
        saveSentMessage(db, { turnId, actorId: actor_id, body });
        return accepted;
    },
});
