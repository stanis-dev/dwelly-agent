import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { handleEvent } from "../src/agent/handle-event.ts";
import { createRepairDesk } from "../src/agent/repair-desk.ts";
import { getTurn } from "../src/harness/trace.ts";
import { openDb } from "../src/db/client.ts";
import { httpWorld, WorldError } from "../src/world/client.ts";
import { evalWorld, fakeWorldApi } from "../src/evals/fake-world-api.ts";
import type { CaseCreate } from "../src/world/schemas.ts";
import { tenantEmail } from "./events.ts";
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

it("the agent's createCase call lands in the world and in the turn's steps", async () => {
    const db = openDb(":memory:");
    const worldApi = vi.fn<typeof fetch>(fakeWorldApi);
    const { model } = scriptedModel([{ tool: "createCase", input: leak }, { text: "I've opened an emergency case." }], 0);

    const turnId = await handleEvent(db, {
        event: tenantEmail("Water is pouring through my ceiling!", "Emma Clarke"),
        scenarioId: null,
        repairDesk: createRepairDesk(model, evalWorld(worldApi)),
        guard: guardSays(cleanVerdict, 0),
    });

    expect(worldApi).toHaveBeenCalledOnce();
    expect(getTurn(db, turnId)?.steps.find(s => s.kind === "tool")).toMatchObject({
        name: "createCase",
        input: leak,
        output: { status: "open", urgency: "emergency" },
        error: null,
    });
});
