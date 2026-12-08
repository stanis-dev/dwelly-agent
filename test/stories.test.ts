import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { worldEvents } from "../src/db/schema.ts";
import { readState } from "../src/db/state.ts";
import { pollOnce } from "../src/world/intake.ts";
import { storyWorld } from "../src/world/story-world.ts";
import { leakReport } from "./events.ts";
import { cleanVerdict, scriptedModel } from "./scripted-model.ts";

it("feeds generated envelopes and local actions through intake", async () => {
    const db = openDb(":memory:");
    try {
        const world = storyWorld({
            actors: { ada: { name: "Ada" }, c_A: { name: "FlowFix", role: "contractor" } },
            events: [
                { from: "ada", body: "There's water above the sink." },
                { from: "ada", body: "The ceiling is dry now." },
                { from: "c_A", type: "work_order.declined", payload: { reason: { text: "No appointments" } } },
                { type: "building.notice", payload: { nested: [1, 2] } },
            ],
        });
        const clean = { text: JSON.stringify(cleanVerdict) };
        const { model } = scriptedModel(
            [clean, { tool: "createCase", input: leakReport }, { text: "Filed." }, clean, { text: "Read." }, clean, { text: "Read." }],
            0
        );
        const intake = { world, model, guard: model };
        expect(await pollOnce(db, intake)).toMatchObject({ status: "handled", nextCursor: 1 });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "handled", nextCursor: 2 });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "handled", nextCursor: 3 });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "unsupported", nextCursor: 4 });
        expect(await pollOnce(db, intake)).toMatchObject({ status: "empty", nextCursor: 4 });
        const receipts = db.select().from(worldEvents).all();
        expect(receipts.map(r => [r.event?.actor?.id, r.event?.actor?.role, r.event?.channel])).toEqual([
            ["ada", "tenant", "email"],
            ["ada", "tenant", "email"],
            ["c_A", "contractor", "system"],
            [undefined, undefined, "system"],
        ]);
        expect(receipts[2].event?.payload).toEqual({ reason: { text: "No appointments" } });
        expect(receipts[3].event?.payload).toEqual({ nested: [1, 2] });
        expect(readState(db).cases).toMatchObject([{ messages: [{ actorId: "ada" }, { actorId: "ada", body: "The ceiling is dry now." }] }]);
    } finally {
        db.$client.close();
    }
});

it("reads a batch from stdin and rejects an unknown sender before processing its first event", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-story-cli-"));
    const run = (events: object[]) => {
        const child = promisify(execFile)(process.execPath, [join(import.meta.dirname, "../src/stories.ts"), "-"], { cwd: dir });
        child.child.stdin?.end(JSON.stringify({ events }));
        return child;
    };
    const notice = { type: "building.notice", payload: {} };
    try {
        const result = await run([notice]);
        expect(result.stdout).toContain('"status":"unsupported"');
        expect(result.stdout).toContain('"status":"empty"');
        await expect(run([notice, { from: "missing", body: "Hello" }])).rejects.toMatchObject({
            stdout: "",
            stderr: 'Event 2 names unknown actor "missing".\n',
        });
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
