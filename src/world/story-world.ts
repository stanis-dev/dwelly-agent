import { once } from "node:events";
import express from "express";
import { z } from "zod";
import { fakeWorldAction } from "../evals/fake-world-api.ts";
import { httpWorld } from "./client.ts";
import { guessedPayloadTextKey } from "./schemas.ts";

const Batch = z.strictObject({
    actors: z.record(z.string(), z.strictObject({ name: z.string().min(1), role: z.string().min(1).default("tenant") })).default({}),
    events: z.array(
        z.union([
            z.strictObject({ from: z.string(), body: z.string().min(1) }),
            z.strictObject({
                type: z.string().min(1),
                from: z.string().optional(),
                payload: z.record(z.string(), z.unknown()),
                channel: z.enum(["email", "system"]).optional(),
            }),
        ])
    ),
});

export async function startStoryWorld(input: unknown) {
    const batch = Batch.parse(input);
    const start = Date.now();
    const events = batch.events.map((row, i) => {
        if (row.from !== undefined && !Object.hasOwn(batch.actors, row.from)) {
            throw new Error(`Event ${i + 1} names unknown actor "${row.from}".`);
        }
        const type = "body" in row ? "message.received" : row.type;
        const defaultChannel = type === "message.received" ? "email" : "system";
        const channel = "body" in row ? defaultChannel : (row.channel ?? defaultChannel);
        return {
            id: `mock-${i + 1}`,
            cursor: i + 1,
            type,
            channel,
            actor: row.from === undefined ? null : { id: row.from, ...batch.actors[row.from] },
            sim_ms: i * 1000,
            occurred_at: new Date(start + i * 1000).toISOString(),
            payload: "body" in row ? { [guessedPayloadTextKey]: row.body } : row.payload,
        };
    });

    const app = express();
    app.use(express.json());
    app.get("/events", (req, res) => {
        const after = Number(req.query.after ?? 0);
        const limit = Number(req.query.limit ?? 100);
        if (!Number.isSafeInteger(after) || !Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
            res.status(400).json({ error: "invalid_poll" });
            return;
        }
        const offset = Math.max(0, after);
        const page = events.slice(offset, offset + limit);
        res.json({ events: page, next_cursor: page.at(-1)?.cursor ?? after });
    });
    app.use(async (req, res) => {
        const response = fakeWorldAction(req.method, req.path, req.body);
        res.status(response.status)
            .type("json")
            .send(await response.text());
    });
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") {
        throw new Error("Expected a loopback port for the mock world.");
    }
    const world = httpWorld({ baseUrl: `http://127.0.0.1:${address.port}`, token: "local-story", fetch });
    return { world, [Symbol.asyncDispose]: () => server[Symbol.asyncDispose]() };
}
