import { z } from "zod";
import { createApp } from "./app.ts";
import { openDb } from "./db/client.ts";
import { chatgptModel, defaultModelId, ModelId } from "./harness/model.ts";

const env = z
    .object({
        PORT: z.coerce.number().int(),
        DB_PATH: z.string().min(1),
        MODEL: ModelId.default(defaultModelId),
        WORLD_STATE_DIR: z.string().min(1).default("data/live"),
    })
    .parse(process.env);

const model = chatgptModel(env.MODEL);

createApp(openDb(env.DB_PATH), { agent: model, guard: model, judge: model }, { story: "data/stories", live: env.WORLD_STATE_DIR }).listen(env.PORT, () => {
    console.log(`listening on http://localhost:${env.PORT}`);
});
