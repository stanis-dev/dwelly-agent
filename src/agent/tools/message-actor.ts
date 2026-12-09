import { tool } from "ai";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import type { World } from "../../world/client.ts";
import { ActorMessage, type Event } from "../../world/schemas.ts";
import { storedCase } from "../../db/cases.ts";
import { saveSentMessage, sentThisTurn } from "../../db/messages.ts";
import { readState } from "../../db/state.ts";
import { caseOrders } from "../../db/work-orders.ts";

const messageInput = z.object({
    actor_id: z
        .string()
        .min(1)
        .describe("The id of the actor who reads the message: actor.id on an event they sent, actorId on a message in cases or unfiled, or a contractor's id."),
    case_id: z.uuid().nullable().describe("The id of the case the message is about, from cases or as createCase returned it. null when it concerns no case."),
    body: ActorMessage.shape.body.describe("The whole email in plain text, opening with the reader's first name."),
});

type MessageInput = z.infer<typeof messageInput>;
type MessageContext = { world: World; db: Db; turnId: string; event: Event };

const knownActors = (db: Db) => {
        const { cases, unfiled } = readState(db);
        return new Set(
            cases
                .flatMap(held => [held.reporterId].concat(held.messages.map(message => message.actorId), held.workOrders.map(order => order.contractorId)))
                .concat(unfiled.map(message => message.actorId)),
        );
    };

async function refusal({ actor_id, case_id }: MessageInput, { world, db, turnId, event }: MessageContext) {
    if (case_id && !storedCase(db, case_id)) {
        return `The desk holds no case ${case_id}. Pass a case's id from cases, or null.`;
    }
    if (sentThisTurn(db, { turnId, actorId: actor_id })) {
        return `You already wrote to ${actor_id} in this turn, and each person gets one message per turn.`;
    }
    if (actor_id === event.actor?.id) {
        return null;
    }
    const { contractors } = await world.listContractors();
    if (contractors.some(contractor => contractor.id === actor_id)) {
        const taken = case_id !== null && caseOrders(db, case_id).some(order => order.contractorId === actor_id && order.status === "accepted");
        return taken ? null : `${actor_id} has not accepted an order on this case. The order itself asks them; message them once they accept.`;
    }
    if (!knownActors(db).has(actor_id)) {
        return `The desk knows no actor ${actor_id}. Pass actor.id from the event, an actorId or reporterId from cases, an actorId from unfiled, or a contractor's id from the directory.`;
    }
    return null;
}

export const messageActor = tool({
    description:
        "Send an email to a tenant, the landlord or a contractor. The reader sees this message and nothing else you write. Returns once the world has accepted it; a reply arrives later as a new event.",
    inputSchema: messageInput,
    contextSchema: z.object({ world: z.custom<World>(), db: z.custom<Db>(), turnId: z.string(), event: z.custom<Event>() }),
    execute: async (message, { context }) => {
        const instructions = await refusal(message, context);
        if (instructions) {
            return { sent: null, instructions };
        }
        const { world, db, turnId } = context;
        const accepted = await world.messageActor(message.actor_id, { body: message.body });
        saveSentMessage(db, { turnId, actorId: message.actor_id, body: message.body, caseId: message.case_id });
        return accepted;
    },
});
