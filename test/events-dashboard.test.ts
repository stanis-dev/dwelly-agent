import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { evalResults, turns, worldEvents } from "../src/db/schema.ts";
import { pollOnce } from "../src/world/intake.ts";
import { startStoryWorld } from "../src/world/story-world.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";
import { tenantEmail, turnWith } from "./events.ts";
import { cleanVerdict, scriptedModel } from "./scripted-model.ts";
import { EventList } from "../web/lib/api.ts";

it("joins receipt and trace history, excludes evaluations before filtering, and keeps failed turns visible", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-events-"));
    await using api = await dashboard(dir);
    const session = openDb(join(dir, storyId + ".db"));
    const source = "story-" + storyId;
    try {
        await using mock = await startStoryWorld({
            actors: { a: { name: "Alice" } },
            events: [
                { from: "a", body: "My kitchen door sticks." },
                { type: "fixture.notice", payload: { note: "Changed address" } },
                { from: "a", body: "Has the joiner replied?" },
            ],
        });
        const model = scriptedModel(
            [{ text: "Read." }, { tool: "createWorkOrder", input: { case_id: "e9de4a56-6666-4ad2-9456-35dfe2f66f31", contractor_id: "absent" } }],
            0
        ).model;
        const verdict = { text: JSON.stringify(cleanVerdict) };
        const intake = { world: mock.world, model, guard: scriptedModel([verdict, verdict], 0).model };
        const first = await pollOnce(session, intake);
        await pollOnce(session, intake);
        await expect(pollOnce(session, intake)).rejects.toThrow("(error)");
        const failed = session.select().from(worldEvents).where(eq(worldEvents.nextCursor, 3)).get();
        expect(failed?.status).toBe("started");
        expect(failed?.turnId).toBeTruthy();
        session.update(worldEvents).set({ turnId: null }).run(); // Older receipts carry only the incoming event identity.
        session
            .insert(worldEvents)
            .values([
                { nextCursor: 4, status: "empty" },
                { nextCursor: 5, status: "duplicate", event: failed?.event },
            ])
            .run();
        const legacy = { ...turnWith(), id: "standalone", event: tenantEmail("Historic boiler", "Legacy"), outcome: "handled" } as const;
        const evalTurn = { ...legacy, id: "scenario", scenarioId: "synthetic", event: tenantEmail("Eval-only-marker", "Alice") };
        const judged = { ...evalTurn, id: "judged", scenarioId: null };
        api.db
            .insert(turns)
            .values([...session.select().from(turns).all(), legacy, evalTurn, judged])
            .run();
        api.db.insert(evalResults).values({ turnId: judged.id, verdicts: [] }).run();
        const list = async (query: string) => EventList.parse(await api.request(query, "GET")).items;
        const all = await list("");
        expect(all).toHaveLength(4);
        expect(all.map(row => row.session).filter(s => s === source)).toHaveLength(3);
        expect(all.filter(row => row.outcome === "handled")).toHaveLength(2);
        const errors = await list("?outcome=error");
        expect(errors).toMatchObject([{ nextCursor: 3, status: "started", outcome: "error" }]);
        expect(errors[0].reason).toContain("404");
        expect(await api.request(itemPath(3), "GET")).toMatchObject({ trace: { id: failed?.turnId, outcome: "error" } });
        expect(await list("?outcome=escalated")).toMatchObject([{ nextCursor: 2, status: "unsupported", turnId: null }]);
        expect(await list("?search=LEGACY&outcome=handled")).toMatchObject([{ key: legacy.id, session: "shared" }]);
        expect(await list("?search=Eval-only-marker&sort=cost&dir=asc")).toEqual([]);
        const sorted = await list("?sort=cost&dir=desc&outcome=handled");
        expect(sorted.map(row => row.cost)).toEqual([expect.any(Number), 0]);
        expect(sorted[0].cost).toBeGreaterThan(0);
        expect(await api.request("/trace/" + first.turnId, "GET")).toMatchObject({ session: source, nextCursor: 1 });
        await expect(api.request("/shared/scenario", "GET")).rejects.toThrow("404");
        await expect(api.request("/trace/judged", "GET")).rejects.toThrow("404");
        expect((await fetch(api.origin + "/evals/runs/scenario")).status).toBe(200);
        expect((await fetch(api.origin + "/evals/runs/judged")).status).toBe(200);
        expect((await fetch(api.origin + "/evals/runs/standalone")).status).toBe(404);
        const history: unknown = await (await fetch(api.origin + "/evals/runs")).json();
        expect(history).toMatchObject({ runs: [{ id: "scenario" }, { id: "judged" }], hasNext: false });
        await expect(api.request(itemPath(2) + "/ack", "POST")).rejects.toThrow("404");
        session.insert(worldEvents).values({ nextCursor: 6, event: legacy.event, status: "handled", turnId: legacy.id }).run();
        expect(await list("?search=LEGACY")).toMatchObject([{ session: source, nextCursor: 6, turnId: legacy.id }]);
        expect(await api.request(itemPath(6), "GET")).toMatchObject({ trace: { id: legacy.id } });
        expect(api.db.select().from(evalResults).all()).toHaveLength(1);
    } finally {
        session.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

it("retains a standalone guard block with its reason and original trace", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-standalone-"));
    await using api = await dashboard(dir);
    try {
        const verdict = { flagged: true, category: "abuse", reason: "Threatens another resident." };
        const turn = {
            ...turnWith({
                kind: "model",
                name: "message-guard",
                model: "gpt-6-luna",
                startedAt: new Date().toISOString(),
                durationMs: 5,
                input: [],
                inputTokens: 2,
                outputTokens: 1,
                cost: 0.01,
                finishReason: "stop",
                output: { text: JSON.stringify(verdict), toolCalls: [] },
            }),
            outcome: "flagged",
        } as const;
        api.db.insert(turns).values(turn).run();
        expect(await api.request("/shared/turn-1", "GET")).toMatchObject({
            outcome: "escalated",
            status: "flagged",
            guardCategory: "abuse",
            reason: verdict.reason,
        });
        expect(api.db.select().from(turns).all()).toEqual([turn]);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
