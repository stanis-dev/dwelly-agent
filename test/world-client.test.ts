import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { handleEvent } from "../src/agent/handle-event.ts";
import { createRepairDesk } from "../src/agent/repair-desk.ts";
import { getTurn } from "../src/harness/trace.ts";
import { openDb } from "../src/db/client.ts";
import { cases, messages } from "../src/db/schema.ts";
import { readState } from "../src/agent/state.ts";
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
        repairDesk: createRepairDesk(model, evalWorld(worldApi), db),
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

it("the agent's listContractors call returns the world's directory to the agent", async () => {
    const db = openDb(":memory:");
    const { model } = scriptedModel([{ tool: "listContractors", input: {} }, { text: "FlowFix fits." }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        repairDesk: createRepairDesk(model, evalWorld(fakeWorldApi), db),
        guard: guardSays(cleanVerdict, 0),
    });

    expect(getTurn(db, turnId)?.steps.find(s => s.kind === "tool")).toMatchObject({ name: "listContractors", input: {}, output: { contractors }, error: null });
});

it("the agent's messageActor call reaches the world and lands in the turn's steps", async () => {
    const db = openDb(":memory:");
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
    const reply = { actor_id: "act_tenant_1", body: "Emma, please keep away from the light fitting." };
    const { model } = scriptedModel([{ tool: "messageActor", input: reply }, { text: "Sent." }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        repairDesk: createRepairDesk(model, evalWorld(worldApi), db),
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
    const reply = { actor_id: "act_tenant_1", body: "Emma, please keep away from the light fitting." };
    const handled = async (answers: Parameters<typeof scriptedModel>[0]) => {
        const db = openDb(":memory:");
        const repairDesk = createRepairDesk(scriptedModel(answers, 0).model, evalWorld(fakeWorldApi), db);
        await handleEvent(db, { event: water, scenarioId: null, repairDesk, guard: guardSays(cleanVerdict, 0) });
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
