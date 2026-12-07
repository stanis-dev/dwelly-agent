import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { openDb, type Db } from "./db/client.ts";
import { turns } from "./db/schema.ts";
import { chatgptModel, ModelId } from "./harness/model.ts";
import { pollOnce } from "./world/intake.ts";
import { startStoryWorld } from "./world/story-world.ts";

export function copyStoryTurns(batch: Db, viewerPath: string) {
    const sqlite = new Database(viewerPath, { fileMustExist: true });
    try {
        drizzle(sqlite).transaction(tx => {
            for (const turn of batch.select().from(turns).all()) {
                tx.insert(turns).values(turn).run();
            }
        });
    } finally {
        sqlite.close();
    }
}

async function main() {
    const { values, positionals } = parseArgs({ options: { "viewer-db": { type: "string" } }, allowPositionals: true });
    const [file] = positionals;
    const stdin = !file || file === "-";
    if (positionals.length > 1 || (stdin && process.stdin.isTTY)) {
        throw new Error("Usage: pnpm stories [--viewer-db /path/to/agent.db] /path/to/batch.json (or pipe JSON to stdin)");
    }
    const input: unknown = JSON.parse(readFileSync(stdin ? 0 : file, "utf8"));
    const model = chatgptModel(ModelId.parse(process.env.MODEL ?? "gpt-6-luna"));
    await using session = await startStoryWorld(input);
    const path = resolve("data/stories", `${randomUUID()}.db`);
    const db = openDb(path);
    console.log(`Story database: ${path}`);
    try {
        for (;;) {
            // oxlint-disable-next-line no-await-in-loop -- Later events see the cases and messages saved by earlier turns.
            const receipt = await pollOnce(db, { world: session.world, model, guard: model });
            console.log(JSON.stringify(receipt));
            if (receipt.status === "empty") {
                break;
            }
        }
    } finally {
        try {
            if (values["viewer-db"]) {
                copyStoryTurns(db, values["viewer-db"]);
                console.log(`Copied story turns to ${resolve(values["viewer-db"])}`);
            }
        } finally {
            db.$client.close();
        }
    }
}

if (import.meta.main) {
    try {
        await main();
    } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exitCode = 1;
    }
}
