import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { handleEvent } from "../src/agent/handle-event.ts";
import { getTurn } from "../src/db/turns.ts";
import { openDb } from "../src/db/client.ts";
import { cases, messages } from "../src/db/schema.ts";
import { readState, writeState, type CaseState, type CaseWorkOrder } from "../src/db/state.ts";
import { httpWorld, WorldError } from "../src/world/client.ts";
import { contractors, evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import { eventText, type CaseCreate, type Event } from "../src/world/schemas.ts";
import { emailFrom, leakReport, tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

const leak = { title: "Water pouring through bathroom ceiling", urgency: "emergency" } satisfies CaseCreate;

const created = {
    id: "3f6c2a9e-8b1d-4c7a-9e2f-5a4b3c2d1e0f",
    title: leak.title,
    description: null,
    urgency: "emergency",
    property_id: null,
    status: "open",
    created_at: "2026-12-09T13:02:00Z",
    updated_at: "2026-12-09T13:02:00Z",
};

const answering = (status: number, body: unknown) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })));

describe("httpWorld", () => {
    it("posts the case with the session's token and returns the world's case", async () => {
        const fetch = answering(201, created);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });

        expect(await world.createCase(leak)).toEqual(created);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://world.test/cases"), {
            method: "POST",
            headers: { authorization: "Bearer tok", "content-type": "application/json" },
            body: JSON.stringify(leak),
        });
    });

    it("posts a message to the actor's address and returns the world's receipt", async () => {
        const accepted = { status: "accepted", note: "Queued." };
        const fetch = answering(202, accepted);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });

        expect(await world.messageActor("act_tenant_1", { body: "A plumber is on the way." })).toEqual(accepted);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://world.test/actors/act_tenant_1/messages"), {
            method: "POST",
            headers: { authorization: "Bearer tok", "content-type": "application/json" },
            body: JSON.stringify({ body: "A plumber is on the way." }),
        });
    });

    it("gets the contractor directory without a body", async () => {
        const directory = { contractors: [{ id: "c_A", name: "FlowFix Plumbing Ltd", trade: "plumber", rating: 4.8, availability: "Today" }] };
        const fetch = answering(200, directory);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });

        expect(await world.listContractors()).toEqual(directory);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://world.test/contractors"), {
            method: "GET",
            headers: { authorization: "Bearer tok", "content-type": "application/json" },
            body: null,
        });
    });

    it("posts a work order and returns the world's order", async () => {
        const order = { case_id: created.id, contractor_id: "c_A" };
        const raised = {
            id: "5d0c7e1b-3f2a-4b8e-9c61-7a4e2d9f0b13",
            ...order,
            slot: null,
            status: "pending",
            cost_estimate_gbp: null,
            landlord_approved: null,
            created_at: "2026-12-09T13:03:00Z",
        };
        const fetch = answering(201, raised);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });

        expect(await world.createWorkOrder(order)).toEqual(raised);
        expect(fetch).toHaveBeenCalledExactlyOnceWith(new URL("https://world.test/work-orders"), {
            method: "POST",
            headers: { authorization: "Bearer tok", "content-type": "application/json" },
            body: JSON.stringify(order),
        });
    });

    it("turns a refusal into a WorldError with the world's code and hint", async () => {
        const world = httpWorld({
            baseUrl: "https://world.test",
            token: "tok",
            fetch: answering(429, { error: "rate_limited", hint: "Wait a minute." }),
        });
        await expect(world.createCase(leak)).rejects.toMatchObject({ status: 429, error: "rate_limited", hint: "Wait a minute." });
        await expect(world.createCase(leak)).rejects.toBeInstanceOf(WorldError);
    });

    it("sends nothing when the body breaks the spec", async () => {
        const fetch = answering(201, created);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });
        await expect(world.createCase({ ...leak, title: "" })).rejects.toThrow(ZodError);
        expect(fetch).not.toHaveBeenCalled();
    });
});

it("the agent's createCase call lands in the world, in the turn's steps and in the cases table", async () => {
    const db = openDb(":memory:");
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
    const { model } = scriptedModel([{ tool: "createCase", input: leakReport }, { text: "I've opened an emergency case." }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        agent: { model: model, world: evalWorld(worldApi) },
        guard: guardSays(cleanVerdict, 0),
    });

    expect(worldApi).toHaveBeenCalledOnce();
    expect(getTurn(db, turnId)?.steps.find(s => s.kind === "tool")).toMatchObject({
        name: "createCase",
        input: leakReport,
        output: { status: "open", urgency: "emergency" },
        error: null,
    });
    expect(db.select().from(cases).all()).toMatchObject([
        {
            turnId,
            reporterId: "act_tenant_1",
            title: leakReport.title,
            description: `${leakReport.description}\n\nUrgency emergency: ${leakReport.rationale}`,
            urgency: "emergency",
            rationale: leakReport.rationale,
            status: "open",
            propertyId: null,
        },
    ]);
});

const contractorSearch = async (trade: string, worldApi: typeof fetch) => {
    const db = openDb(":memory:");
    const { model } = scriptedModel([{ tool: "listContractors", input: { trade } }, { text: "Done." }], 0);
    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        agent: { model, world: evalWorld(worldApi) },
        guard: guardSays(cleanVerdict, 0),
    });
    return getTurn(db, turnId)?.steps.find(s => s.kind === "tool");
};

const plumbers = contractors.filter(c => c.trade === "plumber");

describe("the agent's listContractors call", () => {
    it("returns only the contractors of the trade, whatever its letter case", async () => {
        expect(await contractorSearch("Plumber", fakeWorldApi())).toMatchObject({ input: { trade: "Plumber" }, output: { contractors: plumbers }, error: null });
    });

    it("lists each of the directory's trades once when none has the trade asked for, with what to do next", async () => {
        const { output } = (await contractorSearch("heating engineer", fakeWorldApi())) ?? {};
        expect(output).toMatchObject({ contractors: [], trades: ["plumber", "electrician"] });
        expect(JSON.stringify(output)).toContain("The directory has no heating engineer.");
    });

    it("hands the world's refusal back to the agent as the tool's error", async () => {
        const refused = await contractorSearch("plumber", answering(503, { error: "unavailable", hint: "Try again." }));
        expect(refused).toMatchObject({ output: null, error: "Error: world answered 503 unavailable: Try again." });
    });
});

const reportedAt = new Date("2026-12-09T13:00:00Z");
const openLeak: CaseState = {
    id: created.id,
    turnId: "turn-0",
    reporterId: "act_tenant_1",
    title: leak.title,
    description: null,
    classification: { urgency: "emergency", rationale: leakReport.rationale },
    propertyId: null,
    status: "open",
    messages: [],
    workOrders: [],
    createdAt: reportedAt,
    updatedAt: reportedAt,
};

const orderRaising = async (order: object, worldApi: typeof fetch, workOrders: CaseWorkOrder[] = []) => {
    const db = openDb(":memory:");
    writeState(db, { cases: [{ ...openLeak, workOrders }], unfiled: [] });
    const { model } = scriptedModel([{ tool: "createWorkOrder", input: order }, { text: "Done." }], 0);
    const turnId = await handleEvent(db, {
        event: { ...tenantEmail("Water is coming through my ceiling from the flat above!", "Jamal Reid"), actor: { id: "act_tenant_2", role: "tenant", name: "Jamal Reid" } },
        scenarioId: null,
        agent: { model, world: evalWorld(worldApi) },
        guard: guardSays(cleanVerdict, 0),
    });
    return { step: getTurn(db, turnId)?.steps.find(s => s.kind === "tool"), orders: readState(db).cases[0].workOrders };
};

describe("the agent's createWorkOrder call", () => {
    it("raises a pending order in the world and saves it under the case", async () => {
        const order = { case_id: openLeak.id, contractor_id: "c_A" };
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const { step, orders } = await orderRaising(order, worldApi);

        expect(worldApi).toHaveBeenCalledExactlyOnceWith(
            new URL("https://world.eval/work-orders"),
            expect.objectContaining({ method: "POST", body: JSON.stringify(order) })
        );
        expect(step).toMatchObject({ name: "createWorkOrder", input: order, output: { ...order, status: "pending" }, error: null });
        expect(orders).toMatchObject([{ contractorId: "c_A", slot: null, status: "pending", costEstimateGbp: null, landlordApproved: false }]);
    });

    it("hands the world's refusal back for a contractor outside the directory and saves no order", async () => {
        const { step, orders } = await orderRaising({ case_id: openLeak.id, contractor_id: "c_Z" }, fakeWorldApi());
        expect(step).toMatchObject({ output: null, error: "Error: world answered 404 not_found: Unknown contractor or case." });
        expect(orders).toEqual([]);
    });

    it("keeps the case's live order and tells the agent so, without reaching the world", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const { step, orders } = await orderRaising({ case_id: openLeak.id, contractor_id: "c_B" }, worldApi, [acceptedOrder]);
        expect(worldApi).not.toHaveBeenCalled();
        expect(step?.output).toMatchObject({ raised: null });
        expect(JSON.stringify(step?.output)).toContain(`order ${acceptedOrder.id} with c_A`);
        expect(orders).toEqual([acceptedOrder]);
    });

    it("refuses the contractor who declined the case and raises with another", async () => {
        const declined = { ...acceptedOrder, status: "declined" as const };
        const again = await orderRaising({ case_id: openLeak.id, contractor_id: "c_A" }, fakeWorldApi(), [declined]);
        expect(again.step).toMatchObject({ output: { raised: null, instructions: "c_A declined this case. Raise the order with another contractor of that trade." } });
        const other = await orderRaising({ case_id: openLeak.id, contractor_id: "c_B" }, fakeWorldApi(), [declined]);
        expect(other.orders.map(({ contractorId, status }) => `${contractorId} ${status}`).toSorted()).toEqual(["c_A declined", "c_B pending"]);
    });

    it("stops a case id that is no uuid before it reaches the world", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const { orders } = await orderRaising({ case_id: "case-01", contractor_id: "c_A" }, worldApi);
        expect(worldApi).not.toHaveBeenCalled();
        expect(orders).toEqual([]);
    });
});

const acceptedOrder: CaseWorkOrder = {
    id: "8c1e4f2a-3b5d-4e6f-9a7b-1c2d3e4f5a6b",
    contractorId: "c_A",
    slot: null,
    status: "accepted",
    costEstimateGbp: null,
    landlordApproved: false,
    createdAt: reportedAt,
};

const fromContractor = emailFrom("The job comes to £270.", { id: acceptedOrder.contractorId, role: "contractor", name: "FlowFix Plumbing" });
const fromLandlord = emailFrom("Yes, go ahead at £270.", { id: "act_landlord_1", role: "landlord", name: "Mr Hughes" });

type Updating = { worldApi?: typeof fetch; event?: Event };

const orderUpdating = async (update: object, { worldApi, event = tenantEmail("Thursday between 12 and 2 suits me.", "Emma Clarke") }: Updating) => {
    const db = openDb(":memory:");
    const state = { cases: [{ ...openLeak, workOrders: [acceptedOrder] }], unfiled: [] };
    writeState(db, state);
    const { model } = scriptedModel([{ tool: "updateWorkOrder", input: update }, { text: "Done." }], 0);
    const turnId = await handleEvent(db, {
        event,
        scenarioId: null,
        agent: { model, world: evalWorld(worldApi ?? fakeWorldApi(state)) },
        guard: guardSays(cleanVerdict, 0),
    });
    return { step: getTurn(db, turnId)?.steps.find(s => s.kind === "tool"), orders: readState(db).cases[0].workOrders };
};

describe("the agent's updateWorkOrder call", () => {
    it("patches only the fields it names in the world and saves the order under the case", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi({ cases: [{ ...openLeak, workOrders: [acceptedOrder] }] }));
        const { step, orders } = await orderUpdating({ work_order_id: acceptedOrder.id, slot: "Thursday 18 September, 12pm to 2pm" }, { worldApi });

        expect(worldApi).toHaveBeenCalledExactlyOnceWith(
            new URL(`https://world.eval/work-orders/${acceptedOrder.id}`),
            expect.objectContaining({ method: "PATCH", body: JSON.stringify({ slot: "Thursday 18 September, 12pm to 2pm" }) })
        );
        expect(step).toMatchObject({ name: "updateWorkOrder", output: { id: acceptedOrder.id, slot: "Thursday 18 September, 12pm to 2pm", status: "accepted" }, error: null });
        expect(orders).toMatchObject([{ slot: "Thursday 18 September, 12pm to 2pm", status: "accepted", costEstimateGbp: null, landlordApproved: false }]);
    });

    it("writes the price the order's contractor quoted, and the landlord's approval", async () => {
        const quoted = await orderUpdating({ work_order_id: acceptedOrder.id, cost_estimate_gbp: 270 }, { event: fromContractor });
        expect(quoted.orders).toMatchObject([{ costEstimateGbp: 270 }]);
        const approved = await orderUpdating({ work_order_id: acceptedOrder.id, landlord_approved: true }, { event: fromLandlord });
        expect(approved.orders).toMatchObject([{ landlordApproved: true }]);
    });

    it("refuses each field from someone who cannot settle it, without reaching the world", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const refused = [
            await orderUpdating({ work_order_id: acceptedOrder.id, cost_estimate_gbp: 270 }, { worldApi }),
            await orderUpdating({ work_order_id: acceptedOrder.id, landlord_approved: true }, { worldApi, event: fromContractor }),
            await orderUpdating({ work_order_id: acceptedOrder.id, slot: "Friday 19 September, 9am to 11am" }, { worldApi, event: fromLandlord }),
            await orderUpdating({ work_order_id: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", slot: "Friday 19 September, 9am to 11am" }, { worldApi }),
        ];
        expect(refused.map(({ step }) => step?.output)).toMatchObject(refused.map(() => ({ updated: null })));
        expect(refused.map(({ orders }) => orders)).toEqual(refused.map(() => [acceptedOrder]));
        expect(worldApi).not.toHaveBeenCalled();
    });

    it("tells the agent when the order already holds what it writes, from anyone, without reaching the world", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const { step, orders } = await orderUpdating({ work_order_id: acceptedOrder.id, landlord_approved: false }, { worldApi });
        expect(step).toMatchObject({ output: { updated: null, instructions: "The order already holds these values, so nothing changed." } });
        expect(orders).toEqual([acceptedOrder]);
        expect(worldApi).not.toHaveBeenCalled();
    });

    it("sends nothing when the call names no field to change", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
        const { orders } = await orderUpdating({ work_order_id: acceptedOrder.id }, { worldApi });
        expect(worldApi).not.toHaveBeenCalled();
        expect(orders).toEqual([acceptedOrder]);
    });
});

const mediumLeak: CaseState = { ...openLeak, classification: { urgency: "medium", rationale: "A slow drip that a bucket catches." } };

const caseUpdating = async (update: object, { worldApi, event = tenantEmail("It's dry now and the light works.", "Emma Clarke") }: Updating = {}) => {
    const db = openDb(":memory:");
    const state = { cases: [mediumLeak], unfiled: [] };
    writeState(db, state);
    const { model } = scriptedModel([{ tool: "updateCase", input: update }, { text: "Done." }], 0);
    const turnId = await handleEvent(db, {
        event,
        scenarioId: null,
        agent: { model, world: evalWorld(worldApi ?? fakeWorldApi(state)) },
        guard: guardSays(cleanVerdict, 0),
    });
    return { step: getTurn(db, turnId)?.steps.find(s => s.kind === "tool"), held: readState(db).cases[0] };
};

describe("the agent's updateCase call", () => {
    it("patches the status in the world and saves it on the case", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi({ cases: [mediumLeak] }));
        const { step, held } = await caseUpdating({ case_id: openLeak.id, status: "resolved" }, { worldApi });

        expect(worldApi).toHaveBeenCalledExactlyOnceWith(
            new URL(`https://world.eval/cases/${openLeak.id}`),
            expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "resolved" }) })
        );
        expect(step).toMatchObject({ name: "updateCase", output: { id: openLeak.id, status: "resolved" }, error: null });
        expect(held).toMatchObject({ status: "resolved", classification: mediumLeak.classification });
    });

    it("saves a higher urgency with the fact that decides it", async () => {
        const rationale = "The water has reached the flat below.";
        const { held } = await caseUpdating({ case_id: openLeak.id, urgency: "high", rationale });
        expect(held).toMatchObject({ status: "open", classification: { urgency: "high", rationale } });
    });

    it("sends nothing for an urgency without its rationale, a status it cannot set, or no change", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi({ cases: [mediumLeak] }));
        expect((await caseUpdating({ case_id: openLeak.id, urgency: "high" }, { worldApi })).held).toMatchObject({ classification: mediumLeak.classification });
        expect((await caseUpdating({ case_id: openLeak.id, status: "in_progress" }, { worldApi })).held).toMatchObject({ status: "open" });
        expect((await caseUpdating({ case_id: openLeak.id }, { worldApi })).held).toMatchObject({ status: "open" });
        expect(worldApi).not.toHaveBeenCalled();
    });

    it("refuses an urgency at or below the case's, an end on a message from anyone but a tenant, and a case the desk does not hold", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi({ cases: [mediumLeak] }));
        const refused = [
            await caseUpdating({ case_id: openLeak.id, urgency: "medium", rationale: "It still drips." }, { worldApi }),
            await caseUpdating({ case_id: openLeak.id, status: "resolved" }, { worldApi, event: fromLandlord }),
            await caseUpdating({ case_id: "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e", status: "closed" }, { worldApi }),
        ];
        expect(refused.map(({ step }) => step?.output)).toMatchObject(refused.map(() => ({ updated: null })));
        expect(refused.map(({ held }) => held)).toMatchObject(refused.map(() => ({ status: "open", classification: mediumLeak.classification })));
        expect(worldApi).not.toHaveBeenCalled();
    });
});

it("the agent's messageActor call reaches the world and lands in the turn's steps", async () => {
    const db = openDb(":memory:");
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi());
    const reply = { actor_id: "act_tenant_1", case_id: null, body: "Emma, please keep away from the light fitting." };
    const { model } = scriptedModel([{ tool: "messageActor", input: reply }, { text: "Sent." }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        agent: { model: model, world: evalWorld(worldApi) },
        guard: guardSays(cleanVerdict, 0),
    });

    expect(worldApi).toHaveBeenCalledExactlyOnceWith(
        new URL("https://world.eval/actors/act_tenant_1/messages"),
        expect.objectContaining({ method: "POST", body: JSON.stringify({ body: reply.body }) })
    );
    expect(getTurn(db, turnId)?.steps.find(s => s.kind === "tool")).toMatchObject({
        name: "messageActor",
        input: reply,
        output: { status: "accepted" },
        error: null,
    });
});

describe("messages in the state", () => {
    const water = tenantEmail("Water is pouring through my ceiling!", "Emma Clarke");
    const reply = { actor_id: "act_tenant_1", case_id: null, body: "Emma, please keep away from the light fitting." };
    const handled = async (answers: Parameters<typeof scriptedModel>[0]) => {
        const db = openDb(":memory:");
        const agent = { model: scriptedModel(answers, 0).model, world: evalWorld(fakeWorldApi()) };
        await handleEvent(db, { event: water, scenarioId: null, agent, guard: guardSays(cleanVerdict, 0) });
        return db;
    };

    it("files the tenant's message and the reply under the case opened in the turn", async () => {
        const db = await handled([{ tool: "createCase", input: leakReport }, { tool: "messageActor", input: reply }, { text: "Done." }]);
        expect(readState(db).cases).toMatchObject([
            {
                classification: { urgency: "emergency", rationale: leakReport.rationale },
                messages: [
                    { from: "tenant", actorId: "act_tenant_1", name: "Emma Clarke", body: eventText(water) },
                    { from: "manager", actorId: "act_tenant_1", name: null, body: reply.body },
                ],
            },
        ]);
    });

    it("files a reply sent before the case was opened", async () => {
        const db = await handled([{ tool: "messageActor", input: reply }, { tool: "createCase", input: leakReport }, { text: "Done." }]);
        expect(readState(db).cases[0].messages.map(message => message.from)).toEqual(["tenant", "manager"]);
    });

    it("keeps messages unfiled when the turn opens no case", async () => {
        const db = await handled([{ tool: "messageActor", input: reply }, { text: "Done." }]);
        expect(readState(db).cases).toEqual([]);
        expect(db.select().from(messages).all()).toMatchObject([
            { caseId: null, from: "tenant" },
            { caseId: null, from: "manager" },
        ]);
    });
});
