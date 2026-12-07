import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { handleEvent } from "../src/agent/handle-event.ts";
import { getTurn } from "../src/db/turns.ts";
import { openDb } from "../src/db/client.ts";
import { cases, messages } from "../src/db/schema.ts";
import { readState, writeState, type CaseState } from "../src/db/state.ts";
import { httpWorld, WorldError } from "../src/world/client.ts";
import { contractors, evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import type { CaseCreate } from "../src/world/schemas.ts";
import { leakReport, tenantEmail } from "./events.ts";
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
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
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
    it("returns only the contractors of the trade", async () => {
        expect(await contractorSearch("electrician", fakeWorldApi)).toMatchObject({
            name: "listContractors",
            input: { trade: "electrician" },
            output: { contractors: [{ id: "c_C", trade: "electrician" }] },
            error: null,
        });
    });

    it("matches the trade whatever its letter case and the spaces around it", async () => {
        expect(await contractorSearch("  Plumber ", fakeWorldApi)).toMatchObject({ output: { contractors: plumbers }, error: null });
    });

    it("leaves out the trades list and the hint when the trade is found", async () => {
        expect((await contractorSearch("plumber", fakeWorldApi))?.output).toEqual({ contractors: plumbers });
    });

    it("lists each of the directory's trades once when none has the trade asked for", async () => {
        expect((await contractorSearch("heating engineer", fakeWorldApi))?.output).toEqual({
            contractors: [],
            trades: ["plumber", "electrician"],
            hint: 'No contractor in the directory has the trade "heating engineer". If one of the listed trades fits the fault, call listContractors again with that trade.',
        });
    });

    it("does not match a trade that only contains the directory's word", async () => {
        expect(await contractorSearch("plumber and electrician", fakeWorldApi)).toMatchObject({
            output: { contractors: [], trades: ["plumber", "electrician"] },
        });
    });

    it("lists no trades when the directory is empty", async () => {
        expect(await contractorSearch("plumber", answering(200, { contractors: [] }))).toMatchObject({ output: { contractors: [], trades: [] }, error: null });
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

const orderRaising = async (order: object, worldApi: typeof fetch) => {
    const db = openDb(":memory:");
    writeState(db, { cases: [openLeak] });
    const { model } = scriptedModel([{ tool: "createWorkOrder", input: order }, { text: "Done." }], 0);
    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        agent: { model, world: evalWorld(worldApi) },
        guard: guardSays(cleanVerdict, 0),
    });
    return { step: getTurn(db, turnId)?.steps.find(s => s.kind === "tool"), orders: readState(db).cases[0].workOrders };
};

describe("the agent's createWorkOrder call", () => {
    it("raises a pending order in the world and saves it under the case", async () => {
        const order = { case_id: openLeak.id, contractor_id: "c_A" };
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
        const { step, orders } = await orderRaising(order, worldApi);

        expect(worldApi).toHaveBeenCalledExactlyOnceWith(
            new URL("https://world.eval/work-orders"),
            expect.objectContaining({ method: "POST", body: JSON.stringify(order) })
        );
        expect(step).toMatchObject({ name: "createWorkOrder", input: order, output: { ...order, status: "pending" }, error: null });
        expect(orders).toMatchObject([{ contractorId: "c_A", slot: null, status: "pending", costEstimateGbp: null, landlordApproved: false }]);
    });

    it("hands the world's refusal back for a contractor outside the directory and saves no order", async () => {
        const { step, orders } = await orderRaising({ case_id: openLeak.id, contractor_id: "c_Z" }, fakeWorldApi);
        expect(step).toMatchObject({ output: null, error: "Error: world answered 404 not_found: Unknown contractor or case." });
        expect(orders).toEqual([]);
    });

    it("stops a case id that is no uuid before it reaches the world", async () => {
        const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
        const { orders } = await orderRaising({ case_id: "case-01", contractor_id: "c_A" }, worldApi);
        expect(worldApi).not.toHaveBeenCalled();
        expect(orders).toEqual([]);
    });
});

it("the agent's messageActor call reaches the world and lands in the turn's steps", async () => {
    const db = openDb(":memory:");
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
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
        const agent = { model: scriptedModel(answers, 0).model, world: evalWorld(fakeWorldApi) };
        await handleEvent(db, { event: water, scenarioId: null, agent, guard: guardSays(cleanVerdict, 0) });
        return db;
    };

    it("files the tenant's message and the reply under the case opened in the turn", async () => {
        const db = await handled([{ tool: "createCase", input: leakReport }, { tool: "messageActor", input: reply }, { text: "Done." }]);
        expect(readState(db).cases).toMatchObject([
            {
                classification: { urgency: "emergency", rationale: leakReport.rationale },
                messages: [
                    { from: "tenant", actorId: "act_tenant_1", name: "Emma Clarke", body: water.text },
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
