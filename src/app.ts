import express from "express";
import type { ErrorRequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import { getTurn, listTurns, turnSorts } from "./harness/trace.ts";
import type { Db } from "./db/client.ts";
import { eventText } from "./world/schemas.ts";
import { scenarios } from "./evals/scenarios.ts";
import { runScenario } from "./evals/run.ts";

export function createApp(db: Db) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    const turnQuery = z.object({
        search: z.string().trim().optional(),
        sort: z.enum(turnSorts).optional(),
        dir: z.enum(["asc", "desc"]).optional(),
    });

    app.get("/turns", (req, res) => {
        res.json(listTurns(db, turnQuery.parse(req.query)));
    });

    app.get("/turns/:id", (req, res) => {
        const turn = getTurn(db, req.params.id);
        if (!turn) {
            res.status(404).json({ error: "no such turn" });
            return;
        }
        res.json({ ...turn, text: eventText(turn.event) });
    });

    app.get("/evals", (_req, res) => {
        res.json(
            scenarios.map(c => ({
                id: c.id,
                group: c.group,
                name: c.name,
                event: { type: c.event.type, channel: c.event.channel, actor: c.event.actor, text: eventText(c.event) },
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
        if (err instanceof ZodError) {
            res.status(400).json({ error: "bad request", message: err.message });
            return;
        }
        console.error(err);
        res.status(500).json({ error: "internal error" });
    };
    app.use(onError);

    return app;
}
