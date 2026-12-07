import type { z } from "zod";
import {
    ActorMessage,
    ActorMessageAccepted,
    Case,
    CaseCreate,
    ContractorsResponse,
    EventsResponse,
    type Event,
    WorkOrder,
    WorkOrderCreate,
    WorldRefusal,
} from "./schemas.ts";

export type World = {
    createCase(body: CaseCreate): Promise<Case>;
    listContractors(): Promise<ContractorsResponse>;
    createWorkOrder(body: WorkOrderCreate): Promise<WorkOrder>;
    messageActor(actorId: string, message: ActorMessage): Promise<z.infer<typeof ActorMessageAccepted>>;
};

export class WorldError extends Error {
    readonly status: number;
    readonly error: string;
    readonly hint: string | null;
    constructor(status: number, error: string, hint: string | null) {
        super(`world answered ${status} ${error}${hint ? `: ${hint}` : ""}`);
        this.status = status;
        this.error = error;
        this.hint = hint;
    }
}

export type LiveWorld = World & { pollEvent(after: number | null): Promise<{ event: Event | null; nextCursor: number }> };

export function httpWorld({ baseUrl, token, fetch }: { baseUrl: string; token: string; fetch: typeof globalThis.fetch }): LiveWorld {
    async function send(method: string, path: string, body: unknown) {
        const res = await fetch(new URL(path, baseUrl), {
            method,
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: body === null ? null : JSON.stringify(body),
        }).catch(error => {
            throw new WorldError(0, "unreachable", String(error));
        });
        const json: unknown = await res.json().catch(() => null);
        if (!res.ok) {
            const refusal = WorldRefusal.safeParse(json);
            if (!refusal.success) {
                throw new WorldError(res.status, "unknown_error", null);
            }
            throw new WorldError(res.status, refusal.data.error, refusal.data.hint ?? null);
        }
        return json;
    }
    return {
        pollEvent: async after => {
            const query = new URLSearchParams({ limit: "1" });
            if (after !== null) {
                query.set("after", String(after));
            }
            const page = EventsResponse.parse(await send("GET", `/events?${query}`, null));
            const event = page.events.at(0) ?? null;
            if (page.events.length > 1 || (event && ((after !== null && event.cursor <= after) || page.next_cursor < event.cursor))) {
                throw new Error("World returned events outside the requested cursor or limit.");
            }
            if (!event && after !== null && page.next_cursor !== after) {
                throw new Error("Empty poll changed the cursor.");
            }
            return { event, nextCursor: page.next_cursor };
        },
        createCase: async body => Case.parse(await send("POST", "/cases", CaseCreate.parse(body))),
        listContractors: async () => ContractorsResponse.parse(await send("GET", "/contractors", null)),
        createWorkOrder: async body => WorkOrder.parse(await send("POST", "/work-orders", WorkOrderCreate.parse(body))),
        messageActor: async (actorId, message) =>
            ActorMessageAccepted.parse(await send("POST", `/actors/${encodeURIComponent(actorId)}/messages`, ActorMessage.parse(message))),
    };
}
