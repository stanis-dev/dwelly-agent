import type { UIMessage } from "ai";
import { describe, expect, it, vi } from "vitest";
import { reply } from "../src/agent/reply.ts";
import { getTurn } from "../src/harness/trace.ts";
import { openDb } from "../src/db/client.ts";
import { fakeWorld, httpWorld, WorldError } from "../src/world/client.ts";
import { guardSays, readText, scriptedModel } from "./scripted-model.ts";

const leak = { title: "Water pouring through bathroom ceiling", urgency: "emergency" as const };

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
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("httpWorld", () => {
    it("posts the case with the session's token and returns the world's case", async () => {
        const fetch = answering(201, created);
        const world = httpWorld({ baseUrl: "https://world.test", token: "tok", fetch });

        expect(await world.createCase(leak)).toEqual(created);
        const [url, init] = fetch.mock.calls[0]!;
        expect(String(url)).toBe("https://world.test/cases");
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok");
        expect(JSON.parse(String(init?.body))).toEqual(leak);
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
        await expect(world.createCase({ ...leak, urgency: "critical" as never })).rejects.toThrow();
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe("fakeWorld", () => {
    it("opens the case the way the live world does, and keeps it", async () => {
        const world = fakeWorld();
        const opened = await world.createCase(leak);
        expect(opened).toMatchObject({ ...leak, status: "open", description: null, property_id: null });
        expect(world.cases).toEqual([opened]);
    });
});

it("the agent's createCase call lands in the world and in the turn's steps", async () => {
    const db = openDb(":memory:");
    const world = fakeWorld();
    const { model } = scriptedModel([{ tool: "createCase", input: leak }, { text: "I've opened an emergency case." }]);
    const message: UIMessage = { id: "m1", role: "user", parts: [{ type: "text", text: "Water is pouring through my ceiling!" }] };

    const { turnId, stream } = await reply(db, { sessionId: "s1", messages: [message], model, guardModel: guardSays(false), world });
    await readText(stream);

    expect(world.cases).toHaveLength(1);
    const step = getTurn(db, turnId)?.steps.find(s => s.kind === "tool");
    expect(step).toMatchObject({ name: "createCase", input: leak, output: { status: "open", urgency: "emergency" }, error: null });
});
