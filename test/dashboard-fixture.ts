import { once } from "node:events";
import { join } from "node:path";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db/client.ts";
import { scriptedModel } from "./scripted-model.ts";

export const storyId = "62ea9bfb-27ec-43ae-b151-409209858027";
export const itemPath = (cursor: number) => `/story-${storyId}/${cursor}`;

export async function dashboard(directory: string) {
    const db = openDb(":memory:");
    const model = scriptedModel([], 0).model;
    const server = createApp(db, { agent: model, guard: model, judge: model }, { story: directory, live: join(directory, "live") }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") {
        throw new Error("Expected a TCP port");
    }
    const base = `http://127.0.0.1:${address.port}/events`;
    return {
        db,
        origin: `http://127.0.0.1:${address.port}`,
        async request(path: string, method: "GET" | "POST"): Promise<unknown> {
            const response = await fetch(base + path, { method });
            if (!response.ok) {
                throw new Error(`${response.status} ${await response.text()}`);
            }
            return response.json();
        },
        async [Symbol.asyncDispose]() {
            await server[Symbol.asyncDispose]();
            db.$client.close();
        },
    };
}
