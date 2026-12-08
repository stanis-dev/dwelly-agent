import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { listEvalRuns } from "../src/db/eval-results.ts";
import { turns } from "../src/db/schema.ts";
import { pollOnce } from "../src/world/intake.ts";
import { storyWorld } from "../src/world/story-world.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";
import { turnWith } from "./events.ts";
import { cleanVerdict, scriptedModel } from "./scripted-model.ts";
import { EventList } from "../web/lib/api.ts";

it("lists a session's events with their outcome, reason and cost, and opens one with its trace", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-events-"));
    await using api = await dashboard(dir);
    const session = openDb(join(dir, storyId + ".db"));
    try {
        const world = storyWorld({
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
        const intake = { world, model, guard: scriptedModel([verdict, verdict], 0).model };
        await pollOnce(session, intake);
        await pollOnce(session, intake);
        await expect(pollOnce(session, intake)).rejects.toThrow("(error)");

        const list = async (query: string) => EventList.parse(await api.request(query));
        expect(await list("")).toMatchObject([
            { nextCursor: 3, status: "started" },
            { nextCursor: 2, status: "unsupported" },
            { nextCursor: 1, status: "handled" },
        ]);
        const errors = await list("?outcome=error");
        expect(errors.map(row => row.nextCursor)).toEqual([3]);
        expect(errors[0].reason).toContain("404");
        expect(await list("?outcome=escalated")).toMatchObject([{ nextCursor: 2, reason: 'No handler for event type "fixture.notice".', cost: null }]);
        expect(await list("?outcome=handled&search=KITCHEN")).toMatchObject([{ nextCursor: 1 }]);
        const byCost = await list("?sort=cost&dir=asc");
        expect(byCost[0].nextCursor).toBe(2);
        expect(byCost.map(row => row.cost ?? 0)).toEqual(byCost.map(row => row.cost ?? 0).toSorted((a, b) => a - b));

        expect(await api.request(itemPath(3))).toMatchObject({ status: "started", trace: { outcome: "error" } });
        expect(await api.request(itemPath(2))).toMatchObject({ status: "unsupported", trace: null });
    } finally {
        session.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

it("lists eval runs and leaves out turns that no scenario ran", () => {
    const db = openDb(":memory:");
    db.insert(turns)
        .values([
            { ...turnWith(), id: "intake" },
            { ...turnWith(), id: "eval", scenarioId: "case-01" },
        ])
        .run();
    expect(listEvalRuns(db, { page: 1, search: "" })).toEqual({ runs: [expect.objectContaining({ id: "eval" })], hasNext: false });
    expect(listEvalRuns(db, { page: 1, search: "case-02" }).runs).toEqual([]);
});
