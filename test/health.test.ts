import type { Server } from "node:http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db/client.ts";
import { cleanVerdict, guardSays, scriptedModel } from "./scripted-model.ts";

let server: Server;
let base: string;

beforeAll(() => {
    const model = scriptedModel([{ text: "unused" }], 0).model;
    server = createApp(openDb(":memory:"), { agent: model, guard: guardSays(cleanVerdict, 0), judge: model }, { story: "data/stories", live: "data/live" }).listen(0);
    const address = server.address();
    if (address === null || typeof address === "string") {
        throw new Error(`expected a TCP address, got ${address}`);
    }
    base = `http://localhost:${address.port}`;
});

afterAll(() => {
    server.close();
});

test("GET /health answers ok", async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
});
