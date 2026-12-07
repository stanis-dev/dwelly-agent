import { randomUUID } from "node:crypto";
import { httpWorld } from "../world/client.ts";
import { ActorMessage, CaseCreate, WorkOrderCreate, type Case, type Contractor, type WorkOrder } from "../world/schemas.ts";

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// The ids, names and trades come from the archive. The live directory is closed until the session, so each rating and availability is our guess.
export const contractors: Contractor[] = [
    { id: "c_A", name: "FlowFix Plumbing Ltd", trade: "plumber", rating: 4.8, availability: "Emergency call-outs day and night" },
    { id: "c_B", name: "Thames & Vale Plumbing", trade: "plumber", rating: 4.5, availability: "Weekdays 8am to 6pm, next working day" },
    { id: "c_C", name: "Bright Spark Electrical", trade: "electrician", rating: 4.7, availability: "Weekdays 8am to 6pm, same day for unsafe electrics" },
];

function raisedOrder(body: unknown) {
    const { case_id, contractor_id, slot, cost_estimate_gbp } = WorkOrderCreate.parse(body);
    if (!contractors.some(contractor => contractor.id === contractor_id)) {
        return answer(404, { error: "not_found", hint: "Unknown contractor or case." });
    }
    const raised: WorkOrder = {
        id: randomUUID(),
        case_id,
        contractor_id,
        slot: slot ?? null,
        status: "pending",
        cost_estimate_gbp: cost_estimate_gbp ?? null,
        landlord_approved: null,
        created_at: new Date().toISOString(),
    };
    return answer(201, raised);
}

export function fakeWorldAction(method: string, pathname: string, body: unknown) {
    if (`${method} ${pathname}` === "GET /contractors") {
        return answer(200, { contractors });
    }
    if (`${method} ${pathname}` === "POST /work-orders") {
        return raisedOrder(body);
    }
    if (`${method} ${pathname}` === "POST /cases") {
        const { title, urgency, description, property_id } = CaseCreate.parse(body);
        const now = new Date().toISOString();
        const opened: Case = {
            id: randomUUID(),
            title,
            urgency,
            description: description ?? null,
            property_id: property_id ?? null,
            status: "open",
            created_at: now,
            updated_at: now,
        };
        return answer(201, opened);
    }
    const actorId = method === "POST" ? /^\/actors\/([^/]+)\/messages$/.exec(pathname)?.[1] : undefined;
    if (actorId) {
        ActorMessage.parse(body);
        return answer(202, { status: "accepted", note: `Queued for ${decodeURIComponent(actorId)}.` });
    }
    return answer(404, { error: "not_found", hint: `The fake world API has no ${method} ${pathname}.` });
}

export const fakeWorldApi: typeof fetch = (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    return Promise.resolve(fakeWorldAction(init?.method ?? "GET", pathname, body));
};

export const evalWorld = (fetch: typeof globalThis.fetch) => httpWorld({ baseUrl: "https://world.eval", token: "eval", fetch });
