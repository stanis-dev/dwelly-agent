import { describe, expect, it, vi } from "vitest";
import { handleEvent } from "../src/agent/handle-event.ts";
import { openDb } from "../src/db/client.ts";
import { readState, writeState, type CaseState, type CaseWorkOrder } from "../src/db/state.ts";
import { getTurn } from "../src/db/turns.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import type { Event } from "../src/world/schemas.ts";
import { tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel, type Answer } from "./scripted-model.ts";

const reportedAt = new Date("2026-12-09T13:00:00Z");
const leak: CaseState = {
    id: "3f6c2a9e-8b1d-4c7a-9e2f-5a4b3c2d1e0f",
    turnId: "turn-0",
    reporterId: "act_tenant_1",
    title: "Tiny leak under the sink",
    description: "A joint under the kitchen sink drips into a tub.",
    classification: { urgency: "medium", rationale: "The leak is small and a tub catches it." },
    propertyId: null,
    status: "open",
    messages: [{ from: "tenant", actorId: "act_tenant_1", name: "Hannah Osei", body: "There's a tiny leak under the kitchen sink.", sentAt: reportedAt }],
    workOrders: [],
    createdAt: reportedAt,
    updatedAt: reportedAt,
};
const secondLeak: CaseState = { ...leak, id: "7a1d4e2b-9c3f-4b6a-8d5e-1f2a3b4c5d6e", title: "Bathroom tap drips", messages: [] };

const fromHannah = tenantEmail("It's dripping a bit faster now.", "Hannah Osei");
const fromNeighbour: Event = { ...fromHannah, actor: { id: "act_tenant_2", role: "tenant", name: "Jamal Reid" }, text: "There's a stain on my ceiling." };
const fromLandlord: Event = { ...fromHannah, actor: { id: "act_landlord_1", role: "landlord", name: "Margaret Whitlow" }, text: "Fine to go ahead." };

type Turn = { held: CaseState[]; event: Event; answers: Answer[] };

const handled = async ({ held, event, answers }: Turn) => {
    const db = openDb(":memory:");
    writeState(db, { cases: held });
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
    const { model, prompts } = scriptedModel(answers, 0);
    const turnId = await handleEvent(db, { event, scenarioId: null, agent: { model, world: evalWorld(worldApi) }, guard: guardSays(cleanVerdict, 0) });
    return { cases: readState(db).cases, step: getTurn(db, turnId)?.steps.find(s => s.kind === "tool"), prompts, worldApi };
};

const senders = (held: CaseState) => held.messages.map(message => `${message.from} ${message.actorId}`);

describe("the agent's view of its cases", () => {
    it("reads every case with its messages and work orders, next to the event", async () => {
        const order = { id: "5d0c7e1b-3f2a-4b8e-9c61-7a4e2d9f0b13", contractorId: "c_B", slot: null, costEstimateGbp: null, landlordApproved: false };
        const pending: CaseWorkOrder = { ...order, status: "pending", createdAt: reportedAt };
        const { prompts } = await handled({ held: [{ ...leak, workOrders: [pending] }], event: fromHannah, answers: [{ text: "Nothing to do." }] });

        const texts = prompts[0]
            .flatMap(message => (message.role === "user" ? message.content : []))
            .flatMap(part => (part.type === "text" ? [part.text] : []));
        const seen: unknown = JSON.parse(texts.join(""));
        expect(seen).toMatchObject({
            cases: [
                { id: leak.id, title: leak.title, status: "open", messages: [{ body: leak.messages[0].body }], workOrders: [{ ...order, status: "pending" }] },
            ],
            event: { id: fromHannah.id, text: fromHannah.text },
        });
    });
});

describe("messages on a later turn", () => {
    it("files the event's message and the reply under the case the reply names", async () => {
        const reply = { actor_id: "act_tenant_2", case_id: leak.id, body: "Jamal, a plumber comes today." };
        const { cases } = await handled({ held: [leak], event: fromNeighbour, answers: [{ tool: "messageActor", input: reply }, { text: "Done." }] });
        expect(senders(cases[0])).toEqual(["tenant act_tenant_1", "tenant act_tenant_2", "manager act_tenant_2"]);
    });

    it("refuses a message for a case the desk does not hold, before it reaches the world", async () => {
        const reply = { actor_id: "act_tenant_2", case_id: secondLeak.id, body: "Jamal, a plumber comes today." };
        const { step, worldApi } = await handled({ held: [leak], event: fromNeighbour, answers: [{ tool: "messageActor", input: reply }, { text: "Done." }] });
        expect(step).toMatchObject({ output: null, error: `Error: The desk holds no case ${secondLeak.id}. Pass a case's id from cases, or null.` });
        expect(worldApi).not.toHaveBeenCalled();
    });

    it("files the event's message under the case a work order is raised for", async () => {
        const order = { case_id: leak.id, contractor_id: "c_A" };
        const { cases } = await handled({ held: [leak], event: fromLandlord, answers: [{ tool: "createWorkOrder", input: order }, { text: "Done." }] });
        expect(senders(cases[0])).toEqual(["tenant act_tenant_1", "landlord act_landlord_1"]);
        expect(cases[0].workOrders).toMatchObject([{ contractorId: "c_A", status: "pending" }]);
    });

    it("files a message the agent leaves unanswered under the sender's only case", async () => {
        const { cases } = await handled({ held: [leak], event: fromHannah, answers: [{ text: "Nothing to do." }] });
        expect(cases[0].messages.map(message => message.body)).toEqual([leak.messages[0].body, fromHannah.text]);
    });

    it("leaves an unanswered message unfiled when its sender has two cases or none", async () => {
        const twoCases = await handled({ held: [leak, secondLeak], event: fromHannah, answers: [{ text: "Nothing to do." }] });
        expect(twoCases.cases.map(held => held.messages.length)).toEqual([1, 0]);
        const stranger = await handled({ held: [leak], event: fromNeighbour, answers: [{ text: "Nothing to do." }] });
        expect(stranger.cases[0].messages).toHaveLength(1);
    });
});
