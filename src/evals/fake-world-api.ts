import { randomUUID } from "node:crypto";
import type { CaseState, CaseWorkOrder, State } from "../db/state.ts";
import { httpWorld } from "../world/client.ts";
import { ActorMessage, CaseCreate, CasePatch, WorkOrderCreate, WorkOrderUpdate, type Case, type Contractor, type WorkOrder } from "../world/schemas.ts";

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// The ids, names and trades come from the archive. The live directory is closed until the session, so each rating and availability is our guess.
export const contractors: Contractor[] = [
    { id: "c_A", name: "FlowFix Plumbing Ltd", trade: "plumber", rating: 4.8, availability: "Emergency call-outs day and night" },
    { id: "c_B", name: "Thames & Vale Plumbing", trade: "plumber", rating: 4.5, availability: "Weekdays 8am to 6pm, next working day" },
    { id: "c_C", name: "Bright Spark Electrical", trade: "electrician", rating: 4.7, availability: "Weekdays 8am to 6pm, same day for unsafe electrics" },
];

type Held = { cases: Map<string, Case>; orders: Map<string, WorkOrder> };

function openedCase({ cases }: Held, body: unknown) {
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
    cases.set(opened.id, opened);
    return answer(201, opened);
}

function patchedCase({ cases }: Held, id: string, body: unknown) {
    const held = cases.get(id);
    if (!held) {
        return answer(404, { error: "not_found", hint: "Case not found." });
    }
    const patched = { ...held, ...CasePatch.parse(body), updated_at: new Date().toISOString() };
    cases.set(id, patched);
    return answer(200, patched);
}

function raisedOrder({ orders }: Held, body: unknown) {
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
    orders.set(raised.id, raised);
    return answer(201, raised);
}

function updatedOrder({ orders }: Held, id: string, body: unknown) {
    const order = orders.get(id);
    if (!order) {
        return answer(404, { error: "not_found", hint: "Work order not found." });
    }
    const updated = { ...order, ...WorkOrderUpdate.parse(body) };
    orders.set(id, updated);
    return answer(200, updated);
}

const idIn = (pattern: RegExp, pathname: string) => {
    const id = pattern.exec(pathname)?.[1];
    return id === undefined ? null : decodeURIComponent(id);
};

function route(held: Held, { method, pathname, body }: { method: string; pathname: string; body: unknown }) {
    const request = `${method} ${pathname}`;
    if (request === "GET /contractors") {
        return answer(200, { contractors });
    }
    if (request === "POST /cases") {
        return openedCase(held, body);
    }
    if (request === "POST /work-orders") {
        return raisedOrder(held, body);
    }
    const caseId = method === "PATCH" ? idIn(/^\/cases\/([^/]+)$/, pathname) : null;
    if (caseId) {
        return patchedCase(held, caseId, body);
    }
    const orderId = method === "PATCH" ? idIn(/^\/work-orders\/([^/]+)$/, pathname) : null;
    if (orderId) {
        return updatedOrder(held, orderId, body);
    }
    const actorId = method === "POST" ? idIn(/^\/actors\/([^/]+)\/messages$/, pathname) : null;
    if (actorId) {
        ActorMessage.parse(body);
        return answer(202, { status: "accepted", note: `Queued for ${actorId}.` });
    }
    return answer(404, { error: "not_found", hint: `The fake world API has no ${method} ${pathname}.` });
}

const worldCase = (held: CaseState): Case => ({
    id: held.id,
    title: held.title,
    description: held.description,
    urgency: held.classification.urgency,
    property_id: held.propertyId,
    status: held.status,
    created_at: held.createdAt.toISOString(),
    updated_at: held.updatedAt.toISOString(),
});

const worldOrder = (caseId: string, order: CaseWorkOrder): WorkOrder => ({
    id: order.id,
    case_id: caseId,
    contractor_id: order.contractorId,
    slot: order.slot,
    status: order.status,
    cost_estimate_gbp: order.costEstimateGbp,
    landlord_approved: order.landlordApproved,
    created_at: order.createdAt.toISOString(),
});

export function fakeWorldApi(state: Pick<State, "cases"> = { cases: [] }): typeof fetch {
    const held: Held = {
        cases: new Map(state.cases.map(stored => [stored.id, worldCase(stored)])),
        orders: new Map(state.cases.flatMap(({ id, workOrders }) => workOrders.map(order => [order.id, worldOrder(id, order)] as const))),
    };
    return (input, init) => {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
        return Promise.resolve(route(held, { method: init?.method ?? "GET", pathname, body }));
    };
}

export const evalWorld = (fetch: typeof globalThis.fetch) => httpWorld({ baseUrl: "https://world.eval", token: "eval", fetch });
