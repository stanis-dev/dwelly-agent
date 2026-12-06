import { z } from "zod";
import { createApp } from "./app.ts";
import { openDb } from "./db/client.ts";
import { chatgptModel, ModelId } from "./harness/model.ts";

const env = z
    .object({
        PORT: z.coerce.number().int(),
        DB_PATH: z.string().min(1),
        MODEL: ModelId,
    })
    .parse(process.env);

const model = chatgptModel(env.MODEL);

createApp(openDb(env.DB_PATH), { agent: model, guard: model, judge: model }).listen(env.PORT, () => {
    console.log(`listening on http://localhost:${env.PORT}`);
});
