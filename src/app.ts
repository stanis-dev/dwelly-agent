import express from "express";
import type { ErrorRequestHandler } from "express";
import { pipeUIMessageStreamToResponse, TypeValidationError, validateUIMessages } from "ai";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import { reply } from "./agent/reply.ts";
import { getSession, listSessions, sessionSorts } from "./harness/trace.ts";
import type { Db } from "./db/client.ts";
import { fakeWorld, type World } from "./world/client.ts";
import { scenarios } from "./evals/scenarios.ts";
import { eventText, runScenario } from "./evals/run.ts";

export function createApp(db: Db, world: World = fakeWorld()) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    app.post("/chat", async (req, res) => {
        const sessionId = z.string().parse(req.body?.id);
        const messages = await validateUIMessages({ messages: req.body?.messages });
        const abort = new AbortController();
        res.on("close", () => {
            if (!res.writableFinished) abort.abort();
        });
        const { stream } = await reply(db, { sessionId, messages, world, abortSignal: abort.signal });
        await pipeUIMessageStreamToResponse({ response: res, stream });
    });

    const sessionQuery = z.object({
        search: z.string().trim().optional(),
        sort: z.enum(sessionSorts).optional(),
        dir: z.enum(["asc", "desc"]).optional(),
    });

    app.get("/sessions", (req, res) => {
        res.json(listSessions(db, sessionQuery.parse(req.query)));
    });

    app.get("/sessions/:id", (req, res) => {
        const session = getSession(db, req.params.id);
        if (!session) {
            res.status(404).json({ error: "no such session" });
            return;
        }
        res.json(session);
    });

    app.get("/evals", (_req, res) => {
        res.json(
            scenarios.map(c => ({
                id: c.id,
                group: c.group,
                name: c.name,
                event: { type: c.event.type, channel: c.event.channel, actor: c.event.actor, text: eventText(c) },
                expectations: c.expectations.map(e =>
                    e.kind === "tool" ? { kind: e.kind, name: e.name, tool: e.tool, params: e.params, returns: e.returns, calls: e.calls } : { kind: e.kind, name: e.name }
                ),
            }))
        );
    });

    app.post("/evals/:id/run", async (req, res) => {
        const scenario = scenarios.find(c => c.id === req.params.id);
        if (!scenario) {
            res.status(404).json({ error: "no such eval case" });
            return;
        }
        res.json(await runScenario(db, scenario));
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
