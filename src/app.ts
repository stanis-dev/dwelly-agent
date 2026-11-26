import express from "express";
import type { ErrorRequestHandler } from "express";
import {
    pipeUIMessageStreamToResponse,
    toUIMessageStream,
    TypeValidationError,
    validateUIMessages,
} from "ai";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import { reply } from "./agent/reply.ts";
import { getRun, listRuns } from "./agent/trace.ts";
import type { Db } from "./db/client.ts";

export function createApp(db: Db) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    app.post("/chat", async (req, res) => {
        const chatId = z.string().parse(req.body?.id);
        const messages = await validateUIMessages({ messages: req.body?.messages });
        // When the browser goes away mid-reply, stop the model; the run then ends as "aborted".
        const abort = new AbortController();
        res.on("close", () => {
            if (!res.writableFinished) abort.abort();
        });
        const { runId, result } = await reply(db, { chatId, messages, abortSignal: abort.signal });
        await pipeUIMessageStreamToResponse({
            response: res,
            // The reply carries its runId, so the chat can link to the trace.
            stream: toUIMessageStream({
                stream: result.stream,
                messageMetadata: ({ part }) => (part.type === "start" ? { runId } : undefined),
            }),
        });
    });

    app.get("/runs", (_req, res) => {
        res.json(listRuns(db));
    });

    app.get("/runs/:id", (req, res) => {
        const run = getRun(db, req.params.id);
        if (!run) {
            res.status(404).json({ error: "no such run" });
            return;
        }
        res.json(run);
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
