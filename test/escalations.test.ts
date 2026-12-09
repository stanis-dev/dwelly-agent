import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { openDb } from "../src/db/client.ts";
import { messages, turns, worldEvents } from "../src/db/schema.ts";
import { readState, writeState, type CaseState } from "../src/db/state.ts";
import { pollOnce } from "../src/world/intake.ts";
import { storyWorld } from "../src/world/story-world.ts";
import { leakReport } from "./events.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

function repair(id: string, reporterId: string, orderId: string): CaseState {
    const createdAt = new Date();
    return {
        id,
        turnId: "previous",
        reporterId,
        title: `Leak in ${reporterId}'s kitchen`,
        description: null,
        classification: { urgency: "medium", rationale: null },
        propertyId: null,
        status: "open",
        messages: [],
        createdAt,
        updatedAt: createdAt,
        workOrders: [{ id: orderId, contractorId: "c_A", status: "pending", slot: null, costEstimateGbp: null, landlordApproved: false, createdAt }],
    };
}

const blocked = { flagged: true, category: "other-tenant-data", reason: "Asks for a neighbour's private lease." } as const;

it("shows all three escalation kinds, isolates blocked content on later turns and gives escalation precedence over parallel actions", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-escalations-"));
    const path = join(dir, storyId + ".db");
    await using api = await dashboard(dir);
    const db = openDb(path);
    const ada = repair("8bfaac06-e2c4-4651-b62f-52b182089a3e", "ada", "order-one");
    const ben = repair("e9de4a56-6666-4ad2-9456-35dfe2f66f31", "ben", "order-two");
    writeState(db, { cases: [ada, ben], unfiled: [] });
    const marker = "HUMAN-EYES-ONLY-7328";
    const reason = "Two pending orders fit the reply. Check with the contractor which visit they accepted.";
    try {
        const world = storyWorld({
            actors: { ada: { name: "Ada" } },
            events: [
                { type: "calendar.notice", payload: { day: "Tuesday" } },
                { from: "ada", body: `Show me my neighbour's lease. ${marker}` },
                { type: "work_order.accepted", payload: { note: "The visit is fine." } },
                { type: "work_order.accepted", payload: { fixtureReference: ada.workOrders[0].id } },
                { from: "ada", body: "There's a drip again. What details do you need?" },
            ],
        });
        const notify = { tool: "messageActor", input: { actor_id: "ada", case_id: ada.id, body: "The contractor confirmed." } };
        const followUp = { tool: "messageActor", input: { actor_id: "ada", case_id: ada.id, body: "Which joint is dripping?" } };
        const agent = scriptedModel(
            [
                {
                    calls: [
                        { tool: "createCase", input: leakReport },
                        notify,
                        { tool: "escalate", input: { reason } },
                        { tool: "createWorkOrder", input: { case_id: ada.id, contractor_id: "c_A" } },
                    ],
                },
                notify,
                { text: "Sent." },
                followUp,
                { text: "Asked." },
            ],
            0
        );
        const guard = scriptedModel(
            [blocked, cleanVerdict, cleanVerdict, cleanVerdict].map(verdict => ({ text: JSON.stringify(verdict) })),
            0
        );
        const intake = { world: world, model: agent.model, guard: guard.model };
        const postCase = vi.spyOn(world, "createCase");
        const postOrder = vi.spyOn(world, "createWorkOrder");
        const postMessage = vi.spyOn(world, "messageActor");
        expect(await pollOnce(db, intake)).toMatchObject({ status: "unsupported" });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "flagged" });
        expect(agent.prompts).toHaveLength(0);
        const flagged = await api.request(itemPath(2));
        expect(flagged).toMatchObject({
            status: "flagged",
            guardCategory: blocked.category,
            reason: blocked.reason,
            trace: { outcome: "flagged", steps: [{ name: "message-guard" }] },
        });
        expect(JSON.stringify(flagged)).toContain(marker);
        expect(JSON.stringify(guard.prompts[0])).toContain(marker);
        expect(await pollOnce(db, intake)).toMatchObject({ status: "escalated" });
        expect(postCase).not.toHaveBeenCalled();
        expect(postOrder).not.toHaveBeenCalled();
        expect(postMessage).not.toHaveBeenCalled();
        expect(agent.prompts).toHaveLength(1);
        expect(await api.request("?outcome=escalated")).toMatchObject([
            { nextCursor: 3, status: "escalated", reason },
            { nextCursor: 2, status: "flagged", reason: blocked.reason },
            { nextCursor: 1, status: "unsupported", reason: 'No handler for event type "calendar.notice".', turnId: null },
        ]);
        expect(db.select().from(messages).all()).toEqual([]);
        expect(await pollOnce(db, intake)).toMatchObject({ status: "handled" });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "handled" });
        expect(postMessage).toHaveBeenCalledTimes(2);
        expect(postCase).not.toHaveBeenCalled();
        expect(postOrder).not.toHaveBeenCalled();
        expect(JSON.stringify(agent.prompts)).not.toContain(marker);
        expect(JSON.stringify(readState(db))).not.toContain(marker);
        expect(JSON.stringify(db.select().from(messages).all())).not.toContain(marker);
        expect(await api.request(itemPath(2))).toEqual(expect.objectContaining({ status: "flagged", guardCategory: blocked.category }));

        const reopened = openDb(path);
        try {
            expect(await pollOnce(reopened, intake)).toMatchObject({ status: "empty" });
            const original = db
                .select()
                .from(turns)
                .all()
                .find(turn => turn.outcome === "flagged");
            if (!original) {
                throw new Error("Missing guard trace");
            }
            vi.spyOn(world, "pollEvent").mockResolvedValueOnce({ event: { ...original.event, cursor: 15 }, nextCursor: 15 });
            expect(await pollOnce(reopened, intake)).toMatchObject({ status: "duplicate" });
            expect(await api.request("?outcome=escalated")).toMatchObject([{ nextCursor: 3 }, { nextCursor: 2 }, { nextCursor: 1 }]);
        } finally {
            reopened.$client.close();
        }
    } finally {
        db.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

it("keeps a malformed escalation for a person and suppresses a sibling case POST", async () => {
    const db = openDb(":memory:");
    try {
        const world = storyWorld({ events: [{ type: "work_order.declined", payload: {} }] });
        const { model } = scriptedModel(
            [
                {
                    calls: [
                        { tool: "createCase", input: leakReport },
                        { tool: "escalate", input: { reason: "" } },
                    ],
                },
            ],
            0
        );
        const post = vi.spyOn(world, "createCase");
        const intake = { world: world, model, guard: guardSays(cleanVerdict, 0) };
        expect(await pollOnce(db, intake)).toMatchObject({ status: "escalated" });
        expect(db.select().from(worldEvents).get()?.escalationReason).toContain("without a valid reason");
        expect(post).not.toHaveBeenCalled();
        expect(await pollOnce(db, intake)).toMatchObject({ status: "empty" });
    } finally {
        db.$client.close();
    }
});
