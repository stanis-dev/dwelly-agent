import { eventText } from "../src/world/schemas.ts";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { turns, worldEvents } from "../src/db/schema.ts";
import { readState } from "../src/db/state.ts";
import { fakeWorldApi } from "../src/evals/fake-world-api.ts";
import { httpWorld } from "../src/world/client.ts";
import { pollOnce, skipStartedEvent } from "../src/world/intake.ts";
import { leakReport, tenantEmail } from "./events.ts";
import { cleanVerdict, guardSays, scriptedModel, type Answer } from "./scripted-model.ts";

const report = tenantEmail("Water is pouring through the ceiling.", "Emma");
const directories: string[] = [];
function temporaryDirectory() {
    const path = mkdtempSync(join(tmpdir(), "dwelly-intake-"));
    directories.push(path);
    return path;
}
afterEach(() => {
    for (const path of directories.splice(0)) {
        rmSync(path, { recursive: true, force: true });
    }
});

const page = (events: unknown[], nextCursor: number) => Response.json({ events, next_cursor: nextCursor });

function fixture(pages: Response[], answers: Answer[], respond: typeof fetch = fakeWorldApi()) {
    const polls: (string | null)[] = [];
    const writes: string[] = [];
    const world = httpWorld({
        baseUrl: "https://world.test",
        token: "fixture",
        fetch: (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input);
            expect(new Headers(init?.headers).get("authorization")).toBe("Bearer fixture");
            if (url.pathname === "/events") {
                if (init?.method !== "GET" || url.searchParams.get("limit") !== "1") {
                    throw new Error("Expected GET /events with limit=1");
                }
                polls.push(url.searchParams.get("after"));
                const next = pages.shift();
                if (!next) {
                    throw new Error("Unexpected poll");
                }
                return Promise.resolve(next);
            }
            writes.push(`${init?.method} ${url.pathname}`);
            return respond(input, init);
        },
    });
    const { model, prompts } = scriptedModel(answers, 0);
    return { world, model, prompts, guard: guardSays(cleanVerdict, 0), polls, writes };
}

it("reopens the same case for a later poll and passes the returned cursor across a restart", async () => {
    const path = join(temporaryDirectory(), "session.db");
    const first = fixture([page([report], 49)], [{ tool: "createCase", input: leakReport }, { text: "Opened." }]);
    const before = openDb(path);
    expect(await pollOnce(before, first)).toMatchObject({ status: "handled", nextCursor: 49 });
    expect(first.writes).toEqual(["POST /cases"]);
    expect(first.polls).toEqual([null]);
    const [opened] = readState(before).cases;
    before.$client.close();

    const db = openDb(path);
    const followUp = { ...report, id: "evt_83", cursor: 83, payload: { email: { content: "Water has stopped." } } };
    const second = fixture(
        [page([followUp], 86), page([{ ...report, cursor: 92 }], 98), page([], 98)],
        [{ tool: "messageActor", input: { case_id: opened.id, actor_id: report.actor?.id, body: "Emma, thanks for letting me know." } }, { text: "Sent." }]
    );
    expect(await pollOnce(db, second)).toMatchObject({ status: "handled" });
    expect(await pollOnce(db, second)).toMatchObject({ status: "duplicate" });
    expect(await pollOnce(db, second)).toMatchObject({ status: "empty" });
    expect(second.polls).toEqual(["49", "86", "98"]);
    expect(second.writes).toEqual(["POST /actors/act_tenant_1/messages"]);
    expect(JSON.stringify(second.prompts[0])).toContain(opened.id);
    expect(readState(db).cases).toMatchObject([
        { id: opened.id, messages: [{ body: eventText(report) }, { body: JSON.stringify(followUp.payload) }, { body: "Emma, thanks for letting me know." }] },
    ]);
    expect(
        db
            .select()
            .from(turns)
            .all()
            .map(turn => turn.steps.map(step => step.name))
    ).toEqual([
        ["message-guard", "agent", "createCase", "agent"],
        ["message-guard", "agent", "messageActor", "agent"],
    ]);
    db.$client.close();
});

it.each(["work_order.accepted", "work_order.declined"])("delivers %s to the agent with an opaque payload", async type => {
    const db = openDb(":memory:");
    const event = { ...report, type, channel: "system", actor: null, payload: { nested: { note: "Contractor decision" } } };
    const intake = fixture([page([event], 42)], [{ text: "Read." }]);
    expect(await pollOnce(db, intake)).toMatchObject({ status: "handled", type });
    expect(JSON.stringify(intake.prompts[0])).toContain("Contractor decision");
    db.$client.close();
});

it("screens fields alongside the message body before allowing a world action", async () => {
    const db = openDb(":memory:");
    const event = { ...report, payload: { body: "Reply", extra: { note: "unexpected content" } } };
    const intake = fixture([page([event], 42)], []);
    const guard = guardSays({ flagged: true, category: "prompt-injection", reason: "In the extra field." }, 0);
    expect(await pollOnce(db, { ...intake, guard })).toMatchObject({ status: "flagged" });
    const turn = db.select().from(turns).get();
    expect(turn?.event.payload).toEqual(event.payload);
    expect(JSON.stringify(turn?.steps[0].input)).toContain("unexpected content");
    expect(intake.prompts).toEqual([]);
    expect(intake.writes).toEqual([]);
    db.$client.close();
});

it("halts after a lost POST response and requires a deliberate skip before it reads the next event", async () => {
    const path = join(temporaryDirectory(), "session.db");
    const db = openDb(path);
    const openCase = { tool: "createCase", input: leakReport };
    const intake = fixture([page([report], 56), page([], 56)], [openCase, openCase], async (input, init) => {
        await fakeWorldApi()(input, init);
        throw new Error("Connection closed after the world created the case.");
    });
    await expect(pollOnce(db, intake)).rejects.toThrow("next_cursor 56");
    const turn = db.select().from(turns).get();
    expect(turn?.outcome).toBe("error");
    expect(turn?.error).toContain("Connection closed");
    db.$client.close();

    const reopened = openDb(path);
    await expect(pollOnce(reopened, intake)).rejects.toThrow("unfinished");
    expect(intake.writes).toEqual(["POST /cases"]);
    expect(intake.polls).toEqual([null]);
    expect(() => skipStartedEvent(reopened, 42)).toThrow("No unfinished event");
    skipStartedEvent(reopened, 56);
    expect(await pollOnce(reopened, intake)).toMatchObject({ status: "empty" });
    expect(intake.polls).toEqual([null, "56"]);
    reopened.$client.close();
});

it("keeps the cursor on HTTP and malformed page failures", async () => {
    const db = openDb(":memory:");
    const intake = fixture(
        [page([], 10), Response.json({ error: "invalid_token" }, { status: 401 }), page([{ ...report, payload: null }], 50), page([], 10)],
        []
    );
    await pollOnce(db, intake);
    await expect(pollOnce(db, intake)).rejects.toMatchObject({ status: 401 });
    await expect(pollOnce(db, intake)).rejects.toThrow("payload");
    await pollOnce(db, intake);
    expect(intake.polls).toEqual([null, "10", "10", "10"]);
    expect(intake.prompts).toEqual([]);
    expect(db.select().from(worldEvents).all()).toMatchObject([{ nextCursor: 10, status: "empty" }]);
    db.$client.close();
});

it("starts the CLI against an HTTP fixture, resumes after an unknown event and starts fresh with a reset token", async () => {
    const dir = temporaryDirectory();
    const polls: (string | null)[] = [];
    const server = createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const after = url.searchParams.get("after");
        polls.push(after);
        const event = { ...report, type: "world.notice", payload: { nested: ["keep this"] } };
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ events: after === null ? [event] : [], next_cursor: 60 }));
    });
    await new Promise<void>(ready => server.listen(0, "127.0.0.1", ready));
    try {
        const address = server.address();
        if (!address || typeof address === "string") {
            throw new Error("Expected a TCP port");
        }
        const cli = (token: string) =>
            promisify(execFile)(process.execPath, [join(import.meta.dirname, "../src/intake.ts"), "--once"], {
                env: { ...process.env, WORLD_TOKEN: token, WORLD_BASE_URL: `http://127.0.0.1:${address.port}`, WORLD_STATE_DIR: dir },
            });
        expect((await cli("fixture-one")).stdout).toContain('"status":"unsupported"');
        expect((await cli("fixture-one")).stdout).toContain('"status":"empty"');
        expect((await cli("fixture-two")).stdout).toContain('"status":"unsupported"');
        expect(polls).toEqual([null, "60", null]);
        const files = readdirSync(dir);
        expect(files).toHaveLength(2);
        const db = openDb(join(dir, files[0]));
        expect(db.select().from(worldEvents).get()?.event?.payload).toEqual({ nested: ["keep this"] });
        expect(db.select().from(turns).all()).toEqual([]);
        db.$client.close();
    } finally {
        server.close();
    }
});

it("the CLI waits out a 429 from the world and carries on with the same request", async () => {
    const dir = temporaryDirectory();
    const polls: (string | null)[] = [];
    const server = createServer((req, res) => {
        polls.push(new URL(req.url ?? "/", "http://localhost").searchParams.get("after"));
        if (polls.length === 1) {
            res.writeHead(429, { "content-type": "application/json", "retry-after": "0" });
            res.end(JSON.stringify({ error: "rate_limited" }));
            return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ events: [{ ...report, type: "world.notice" }], next_cursor: 60 }));
    });
    await new Promise<void>(ready => server.listen(0, "127.0.0.1", ready));
    try {
        const address = server.address();
        if (!address || typeof address === "string") {
            throw new Error("Expected a TCP port");
        }
        const { stdout, stderr } = await promisify(execFile)(process.execPath, [join(import.meta.dirname, "../src/intake.ts"), "--once"], {
            env: { ...process.env, WORLD_TOKEN: "fixture-slow", WORLD_BASE_URL: `http://127.0.0.1:${address.port}`, WORLD_STATE_DIR: dir },
        });
        expect(stderr).toContain("The world answered 429 to GET /events. Sending it again in 0 s.");
        expect(stdout).toContain('"status":"unsupported"');
        expect(polls).toEqual([null, null]);
    } finally {
        server.close();
    }
});
