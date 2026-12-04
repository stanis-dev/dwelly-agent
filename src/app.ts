import express from "express";
import type { ErrorRequestHandler } from "express";
import { pipeUIMessageStreamToResponse, TypeValidationError, validateUIMessages } from "ai";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import { reply } from "./agent/reply.ts";
import { getRun, listRuns } from "./agent/trace.ts";
import type { Db } from "./db/client.ts";
import { cases } from "./evals/cases.ts";
import { runCase } from "./evals/run.ts";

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
        const { stream } = await reply(db, { chatId, messages, abortSignal: abort.signal });
        await pipeUIMessageStreamToResponse({ response: res, stream });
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

    app.get("/evals", (_req, res) => {
        res.json(
            cases.map(c => ({
                id: c.id,
                name: c.name,
                message: c.message,
                expectations: c.expectations.map(e => e.name),
            }))
        );
    });

    app.post("/evals/:id/run", async (req, res) => {
        const evalCase = cases.find(c => c.id === req.params.id);
        if (!evalCase) {
            res.status(404).json({ error: "no such eval case" });
            return;
        }
        res.json(await runCase(db, evalCase));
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
