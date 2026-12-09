import { describe, expect, it, vi } from "vitest";
import { handleEvent } from "../src/agent/handle-event.ts";
import { openDb } from "../src/db/client.ts";
import { readState, writeState, type CaseState, type CaseWorkOrder } from "../src/db/state.ts";
import { getTurn } from "../src/db/turns.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import { eventText, type Event } from "../src/world/schemas.ts";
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
const pending: CaseWorkOrder = {
    id: "5d0c7e1b-3f2a-4b8e-9c61-7a4e2d9f0b13",
    contractorId: "c_B",
    slot: null,
    status: "pending",
    costEstimateGbp: null,
    landlordApproved: false,
    createdAt: reportedAt,
};
const ordered: CaseState = { ...leak, workOrders: [pending] };
const secondLeak: CaseState = { ...leak, id: "7a1d4e2b-9c3f-4b6a-8d5e-1f2a3b4c5d6e", title: "Bathroom tap drips", messages: [] };

const fromHannah = tenantEmail("It's dripping a bit faster now.", "Hannah Osei");
const fromNeighbour: Event = { ...fromHannah, actor: { id: "act_tenant_2", role: "tenant", name: "Jamal Reid" }, payload: { body: "There's a stain on my ceiling." } };
const fromLandlord: Event = { ...fromHannah, actor: { id: "act_landlord_1", role: "landlord", name: "Margaret Whitlow" }, payload: { body: "Fine to go ahead." } };

type Turn = { held: CaseState[]; event: Event; answers: Answer[] };

const handled = async ({ held, event, answers }: Turn) => {
    const db = openDb(":memory:");
    writeState(db, { cases: held, unfiled: [] });
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi({ cases: held }));
    const { model, prompts } = scriptedModel(answers, 0);
    const turnId = await handleEvent(db, { event, scenarioId: null, agent: { model, world: evalWorld(worldApi) }, guard: guardSays(cleanVerdict, 0) });
    const steps = getTurn(db, turnId)?.steps.filter(s => s.kind === "tool") ?? [];
    return { cases: readState(db).cases, step: steps[0], steps, prompts, worldApi };
};

const messageCalls = (worldApi: ReturnType<typeof vi.fn<typeof fetch>>) => worldApi.mock.calls.filter(([url]) => url instanceof URL && url.pathname.endsWith("/messages"));
const writes = (actorId: string, caseId: string | null) => ({ tool: "messageActor", input: { actor_id: actorId, case_id: caseId, body: "Hello." } });
const decides = (type: string): Event => ({
    ...fromHannah,
    type,
    channel: "system",
    actor: { id: "c_B", role: "contractor", name: "Thames & Vale" },
    payload: { work_order_id: pending.id },
});

const senders = (held: CaseState) => held.messages.map(message => `${message.from} ${message.actorId}`);

describe("the agent's view of its cases", () => {
    it("reads every case with its messages and work orders, next to the event", async () => {
        const { prompts } = await handled({ held: [ordered], event: fromHannah, answers: [{ text: "Nothing to do." }] });

        const texts = prompts[0]
            .flatMap(message => (message.role === "user" ? message.content : []))
            .flatMap(part => (part.type === "text" ? [part.text] : []));
        const seen: unknown = JSON.parse(texts.join(""));
        expect(seen).toMatchObject({
            cases: [
                { id: leak.id, title: leak.title, status: "open", messages: [{ body: leak.messages[0].body }], workOrders: [{ id: pending.id, contractorId: "c_B", slot: null, status: "pending", costEstimateGbp: null, landlordApproved: false }] },
            ],
            event: { id: fromHannah.id, payload: fromHannah.payload },
        });
    });
});

describe("messages on a later turn", () => {
    it("files the event's message and the reply under the case the reply names", async () => {
        const reply = { actor_id: "act_tenant_2", case_id: leak.id, body: "Jamal, a plumber comes today." };
        const { cases } = await handled({ held: [leak], event: fromNeighbour, answers: [{ tool: "messageActor", input: reply }, { text: "Done." }] });
        expect(senders(cases[0])).toEqual(["tenant act_tenant_1", "tenant act_tenant_2", "manager act_tenant_2"]);
    });

    it("files the event's message under the case a work order is raised for", async () => {
        const order = { case_id: leak.id, contractor_id: "c_A" };
        const { cases } = await handled({ held: [leak], event: fromLandlord, answers: [{ tool: "createWorkOrder", input: order }, { text: "Done." }] });
        expect(senders(cases[0])).toEqual(["tenant act_tenant_1", "landlord act_landlord_1"]);
        expect(cases[0].workOrders).toMatchObject([{ contractorId: "c_A", status: "pending" }]);
    });

    it("files a message the agent leaves unanswered under the sender's only case", async () => {
        const { cases } = await handled({ held: [leak], event: fromHannah, answers: [{ text: "Nothing to do." }] });
        expect(cases[0].messages.map(message => message.body)).toEqual([leak.messages[0].body, eventText(fromHannah)]);
    });

    it("leaves an unanswered message unfiled when its sender has two cases or none", async () => {
        const twoCases = await handled({ held: [leak, secondLeak], event: fromHannah, answers: [{ text: "Nothing to do." }] });
        expect(twoCases.cases.map(held => held.messages.length)).toEqual([1, 0]);
        const stranger = await handled({ held: [leak], event: fromNeighbour, answers: [{ text: "Nothing to do." }] });
        expect(stranger.cases[0].messages).toHaveLength(1);
    });
});

describe("messages the desk refuses to send, before they reach the world", () => {
    it("refuses a case the desk does not hold", async () => {
        const { step, worldApi } = await handled({ held: [leak], event: fromNeighbour, answers: [writes("act_tenant_2", secondLeak.id), { text: "Done." }] });
        expect(step).toMatchObject({ output: { sent: null, instructions: `The desk holds no case ${secondLeak.id}. Pass a case's id from cases, or null.` }, error: null });
        expect(worldApi).not.toHaveBeenCalled();
    });

    it("refuses a second message to the same reader in one turn", async () => {
        const { steps, worldApi } = await handled({
            held: [leak],
            event: fromHannah,
            answers: [writes("act_tenant_1", leak.id), writes("act_tenant_1", leak.id), { text: "Done." }],
        });
        expect(steps.map(step => step.output)).toMatchObject([{ status: "accepted" }, { sent: null }]);
        expect(messageCalls(worldApi)).toHaveLength(1);
    });

    it("refuses a contractor until they accept an order on the case", async () => {
        const asked = await handled({ held: [ordered], event: fromHannah, answers: [writes("c_B", leak.id), { text: "Done." }] });
        expect(asked.step).toMatchObject({ output: { sent: null } });
        expect(messageCalls(asked.worldApi)).toEqual([]);
        const accepted = await handled({
            held: [{ ...leak, workOrders: [{ ...pending, status: "accepted" }] }],
            event: fromHannah,
            answers: [writes("c_B", leak.id), { text: "Done." }],
        });
        expect(accepted.step).toMatchObject({ output: { status: "accepted" } });
    });

    it("refuses an actor the desk has never met", async () => {
        const { step, worldApi } = await handled({ held: [leak], event: fromHannah, answers: [writes("act_landlord_9", leak.id), { text: "Done." }] });
        expect(step).toMatchObject({ output: { sent: null } });
        expect(messageCalls(worldApi)).toEqual([]);
    });
});

describe("a contractor's decision on a work order", () => {
    it("marks the order accepted and moves the open case to in_progress, in the world too", async () => {
        const { cases, worldApi } = await handled({ held: [ordered], event: decides("work_order.accepted"), answers: [{ text: "Done." }] });
        expect(cases[0]).toMatchObject({ status: "in_progress", workOrders: [{ status: "accepted" }] });
        expect(worldApi).toHaveBeenCalledExactlyOnceWith(
            new URL(`https://world.eval/cases/${leak.id}`),
            expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "in_progress" }) }),
        );
    });

    it("marks the order declined and leaves the case open", async () => {
        const { cases, worldApi } = await handled({ held: [ordered], event: decides("work_order.declined"), answers: [{ text: "Done." }] });
        expect(cases[0]).toMatchObject({ status: "open", workOrders: [{ status: "declined" }] });
        expect(worldApi).not.toHaveBeenCalled();
    });
});
