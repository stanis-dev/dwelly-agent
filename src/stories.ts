import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { openDb } from "./db/client.ts";
import { chatgptModel, defaultModelId, ModelId } from "./harness/model.ts";
import { pollOnce } from "./world/intake.ts";
import { storyWorld } from "./world/story-world.ts";

async function main() {
    const { positionals } = parseArgs({ allowPositionals: true });
    const [file] = positionals;
    const stdin = !file || file === "-";
    if (positionals.length > 1 || (stdin && process.stdin.isTTY)) {
        throw new Error("Usage: pnpm stories /path/to/batch.json (or pipe JSON to stdin)");
    }
    const world = storyWorld(JSON.parse(readFileSync(stdin ? 0 : file, "utf8")));
    const model = chatgptModel(ModelId.default(defaultModelId).parse(process.env.MODEL));
    const path = resolve("data/stories", `${randomUUID()}.db`);
    const db = openDb(path);
    console.log(`Story database: ${path}`);
    try {
        for (;;) {
            // oxlint-disable-next-line no-await-in-loop -- Later events see the cases and messages saved by earlier turns.
            const receipt = await pollOnce(db, { world, model, guard: model });
            console.log(JSON.stringify(receipt));
            if (receipt.status === "empty") {
                break;
            }
        }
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
