import express from "express";
import type { ErrorRequestHandler } from "express";
import {
    pipeUIMessageStreamToResponse,
    toUIMessageStream,
    TypeValidationError,
    validateUIMessages,
} from "ai";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import { reply } from "./agent/reply.ts";
import type { Db } from "./db.ts";

export function createApp(db: Db) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    app.post("/chat", async (req, res) => {
        const messages = await validateUIMessages({ messages: req.body?.messages });
        const result = await reply(messages);
        await pipeUIMessageStreamToResponse({
            response: res,
            stream: toUIMessageStream({ stream: result.stream }),
        });
    });

    const onError: ErrorRequestHandler = (err, _req, res, _next) => {
        if (err instanceof ZodError || TypeValidationError.isInstance(err)) {
            res.status(400).json({ error: "bad request", message: err.message });
            return;
        }
        console.error(err);
        res.status(500).json({ error: "internal error" });
    };
    app.use(onError);

    return app;
}
