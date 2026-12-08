/* oxlint-disable no-await-in-loop -- Each poll needs the cursor and case state left by the previous turn. */
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { openDb } from "./db/client.ts";
import { chatgptModel, defaultModelId, ModelId } from "./harness/model.ts";
import { httpWorld } from "./world/client.ts";
import { pollOnce, skipStartedEvent } from "./world/intake.ts";
import { waitingOutRateLimit } from "./world/rate-limit.ts";

async function waitOut(seconds: number, refused: string) {
    console.warn(`The world answered 429 to ${refused}. Sending it again in ${seconds} s.`);
    await setTimeout(seconds * 1000);
}

async function main() {
    const { values } = parseArgs({ options: { once: { type: "boolean" }, skip: { type: "string" } } });
    const env = z
        .object({
            WORLD_BASE_URL: z.url({ protocol: /^https?$/ }).default("https://167.172.96.156.sslip.io"),
            WORLD_TOKEN: z.string().trim().min(1),
            WORLD_STATE_DIR: z.string().min(1).default("data/live"),
            MODEL: ModelId.default(defaultModelId),
        })
        .parse(process.env);
    const baseUrl = new URL(env.WORLD_BASE_URL).origin;
    const session = createHash("sha256")
        .update(JSON.stringify([baseUrl, env.WORLD_TOKEN]))
        .digest("hex");
    const path = resolve(env.WORLD_STATE_DIR, `${session}.db`);
    const db = openDb(path);
    console.log(`Session database: ${path}`);
    try {
        if (values.skip !== undefined) {
            const cursor = z.coerce.number().int().parse(values.skip);
            skipStartedEvent(db, cursor);
            console.log(`Skipped unfinished event at next_cursor ${cursor}.`);
            return;
        }
        const world = httpWorld({ baseUrl, token: env.WORLD_TOKEN, fetch: waitingOutRateLimit(fetch, waitOut) });
        const model = chatgptModel(env.MODEL);
        const shutdown = new AbortController();
        const stop = () => shutdown.abort();
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
        do {
            const receipt = await pollOnce(db, { world, model, guard: model });
            if (receipt.status !== "empty" || values.once) {
                console.log(JSON.stringify(receipt));
            }
            if (receipt.status === "empty" && !values.once) {
                await setTimeout(2000);
            }
        } while (!values.once && !shutdown.signal.aborted);
    } finally {
        db.$client.close();
    }
}

try {
    await main();
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
