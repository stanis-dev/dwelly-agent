import { z } from "zod";
import { fakeWorldApi } from "../evals/fake-world-api.ts";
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

export function storyWorld(input: unknown) {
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

    const worldApi = fakeWorldApi();
    const storyApi: typeof fetch = (request, init) => {
        const url = new URL(request instanceof Request ? request.url : request);
        if (url.pathname !== "/events") {
            return worldApi(request, init);
        }
        const after = Number(url.searchParams.get("after") ?? 0);
        const page = events.slice(after, after + Number(url.searchParams.get("limit")));
        return Promise.resolve(Response.json({ events: page, next_cursor: page.at(-1)?.cursor ?? after }));
    };
    return httpWorld({ baseUrl: "https://world.story", token: "story", fetch: storyApi });
}
