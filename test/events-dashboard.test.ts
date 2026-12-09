import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { listEvalRuns } from "../src/db/eval-results.ts";
import { turns } from "../src/db/schema.ts";
import { pollOnce, skipStartedEvent } from "../src/world/intake.ts";
import { storyWorld } from "../src/world/story-world.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";
import { leakReport, turnWith } from "./events.ts";
import { cleanVerdict, scriptedModel } from "./scripted-model.ts";
import { CaseDetails, CaseList, EventDetails, EventList } from "../web/lib/api.ts";

it("opens an event with each case its turn touched, and lists every case with its whole thread", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-events-"));
    await using api = await dashboard(dir);
    const session = openDb(join(dir, storyId + ".db"));
    try {
        const world = storyWorld({
            actors: { a: { name: "Alice" } },
            events: [
                { from: "a", body: "Water is pouring through my ceiling." },
                { from: "a", body: "It has reached the light now." },
            ],
        });
        const model = scriptedModel([{ tool: "createCase", input: leakReport }, { text: "Opened." }, { text: "Read." }], 0).model;
        const verdict = { text: JSON.stringify(cleanVerdict) };
        const intake = { world, model, guard: scriptedModel([verdict, verdict], 0).model };
        await pollOnce(session, intake);
        await pollOnce(session, intake);

        const followUp = EventDetails.parse(await api.request(itemPath(2)));
        expect(followUp.cases).toMatchObject([
            {
                title: leakReport.title,
                urgency: "emergency",
                messages: [
                    { body: "Water is pouring through my ceiling.", from: "tenant" },
                    { body: "It has reached the light now.", turnId: followUp.turnId },
                ],
            },
        ]);
        const report = EventDetails.parse(await api.request(itemPath(1)));
        expect(report.cases.map(held => held.messages.length)).toEqual([2]);

        const [listed] = CaseList.parse(await api.cases("")).cases;
        expect(listed).toMatchObject({ session: `story-${storyId}`, title: leakReport.title });
        expect(listed.messages.map(message => message.cursor)).toEqual([1, 2]);
        const opened = CaseDetails.parse(await api.cases(`/story-${storyId}/${listed.id}`));
        expect(opened).toMatchObject(listed);
        expect(opened.turns.map(turn => turn.id)).toEqual([report.turnId, followUp.turnId]);
        await expect(api.cases(`/story-${storyId}/unknown`)).rejects.toThrow("404");
    } finally {
        session.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

it("keeps each message in its case's thread after turns that fail and are skipped", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-events-"));
    await using api = await dashboard(dir);
    const session = openDb(join(dir, storyId + ".db"));
    try {
        const world = storyWorld({
            actors: { a: { name: "Alice" } },
            events: [
                { from: "a", body: "Water is pouring through my ceiling." },
                { from: "a", body: "It has reached the light now." },
                { from: "a", body: "The power went off." },
                { from: "a", body: "Is anyone coming?" },
            ],
        });
        const verdict = { text: JSON.stringify(cleanVerdict) };
        const guard = scriptedModel([verdict, verdict, verdict, verdict], 0).model;
        const opening = scriptedModel([{ tool: "createCase", input: leakReport }, { text: "Opened." }], 0).model;
        const failingTool = scriptedModel([{ tool: "createWorkOrder", input: { case_id: "e9de4a56-6666-4ad2-9456-35dfe2f66f31", contractor_id: "absent" } }], 0).model;
        const failingModel = scriptedModel([], 0).model;
        const later = scriptedModel([{ text: "Read." }], 0);
        await pollOnce(session, { world, guard, model: opening });
        await expect(pollOnce(session, { world, guard, model: failingTool })).rejects.toThrow("(error)");
        skipStartedEvent(session, 2);
        await expect(pollOnce(session, { world, guard, model: failingModel })).rejects.toThrow("(error)");
        skipStartedEvent(session, 3);
        await pollOnce(session, { world, guard, model: later.model });

        const thread = ["Water is pouring through my ceiling.", "It has reached the light now.", "The power went off.", "Is anyone coming?"];
        const { cases: listed } = CaseList.parse(await api.cases(""));
        expect(listed.map(held => held.messages.map(message => [message.cursor, message.body]))).toEqual([thread.map((body, i) => [i + 1, body])]);
        const failed = EventDetails.parse(await api.request(itemPath(2)));
        expect(failed).toMatchObject({ status: "skipped", trace: { outcome: "error" } });
        expect(failed.cases.map(held => held.messages.map(message => message.body))).toEqual([thread]);
        expect(JSON.stringify(later.prompts[0])).toContain("The power went off.");
    } finally {
        session.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

it("lists the cases of every readable session and names the session it could not read", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-events-"));
    await using api = await dashboard(dir);
    const session = openDb(join(dir, storyId + ".db"));
    writeFileSync(join(dir, "broken.db"), "not a database");
    try {
        const world = storyWorld({ actors: { a: { name: "Alice" } }, events: [{ from: "a", body: "Water is pouring through my ceiling." }] });
        const model = scriptedModel([{ tool: "createCase", input: leakReport }, { text: "Opened." }], 0).model;
        await pollOnce(session, { world, model, guard: scriptedModel([{ text: JSON.stringify(cleanVerdict) }], 0).model });

        const list = CaseList.parse(await api.cases(""));
        expect(list.cases).toMatchObject([{ session: `story-${storyId}`, title: leakReport.title }]);
        expect(list.unreadable.map(({ session: name }) => name)).toEqual(["story-broken"]);
        expect(list.unreadable[0].error).toContain("not a database");
    } finally {
        session.$client.close();
        rmSync(dir, { recursive: true, force: true });
    }
});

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
