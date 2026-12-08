import { expect, it } from "vitest";
import { httpWorld } from "../src/world/client.ts";
import { waitingOutRateLimit } from "../src/world/rate-limit.ts";

const opened = {
    id: "0b6f3a52-6c1e-4d0a-9b57-2f1c8e4d7a01",
    title: "Leak",
    description: null,
    urgency: "medium",
    property_id: null,
    status: "open",
    created_at: "2026-12-09T13:00:00Z",
    updated_at: "2026-12-09T13:00:00Z",
};

const tooMany = (headers: Record<string, string>) => () => Response.json({ error: "rate_limited" }, { status: 429, headers });

function worldAnswering(answers: (() => Response)[]) {
    const sent: (string | undefined)[] = [];
    const waits: [number, string][] = [];
    const fetch = waitingOutRateLimit(
        (_input, init) => {
            const answer = answers[Math.min(sent.length, answers.length - 1)];
            sent.push(typeof init?.body === "string" ? init.body : undefined);
            return Promise.resolve(answer());
        },
        (seconds, refused) => {
            waits.push([seconds, refused]);
            return Promise.resolve();
        }
    );
    return { world: httpWorld({ baseUrl: "https://world.test", token: "t", fetch }), sent, waits };
}

const leak = { title: "Leak", urgency: "medium" } as const;

it("waits the seconds the world names, sends the same request again and returns the world's answer", async () => {
    const { world, sent, waits } = worldAnswering([tooMany({ "retry-after": "7" }), () => Response.json(opened, { status: 201 })]);

    await expect(world.createCase(leak)).resolves.toMatchObject({ id: opened.id });
    expect(waits).toEqual([[7, "POST /cases"]]);
    expect(sent).toEqual([JSON.stringify(leak), JSON.stringify(leak)]);
});

it("waits ten seconds when the world names no wait, and a minute at most", async () => {
    const { world, waits } = worldAnswering([
        tooMany({}),
        tooMany({ "retry-after": "Wed, 09 Dec 2026 13:00:00 GMT" }),
        tooMany({ "retry-after": "600" }),
        () => Response.json(opened, { status: 201 }),
    ]);

    await world.createCase(leak);
    expect(waits.map(([seconds]) => seconds)).toEqual([10, 10, 60]);
});

it("hands the 429 back after six retries", async () => {
    const { world, sent, waits } = worldAnswering([tooMany({})]);

    await expect(world.createCase(leak)).rejects.toMatchObject({ status: 429, error: "rate_limited" });
    expect(waits).toHaveLength(6);
    expect(sent).toHaveLength(7);
});

it("passes any other answer on without waiting", async () => {
    const { world, sent, waits } = worldAnswering([() => Response.json({ error: "not_found" }, { status: 404 })]);

    await expect(world.createCase(leak)).rejects.toMatchObject({ status: 404 });
    expect(waits).toEqual([]);
    expect(sent).toHaveLength(1);
});
