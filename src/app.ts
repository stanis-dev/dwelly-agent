import express from "express";
import type { ErrorRequestHandler } from "express";
import { and, desc, eq, isNotNull, like, or, sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import type { Models } from "./harness/model.ts";
import { getTurn } from "./db/turns.ts";
import { evalResults, turns } from "./db/schema.ts";
import type { Db } from "./db/client.ts";
import { scenarios } from "./evals/scenarios.ts";
import { lastResult, runScenario } from "./evals/run.ts";
import { eventsRouter } from "./events.ts";
import type { SessionDirectories } from "./db/session-files.ts";

// oxlint-disable-next-line max-params -- Express takes a handler as an error handler only when it has four parameters.
const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
        next(err);
        return;
    }
    if (err instanceof ZodError) {
        res.status(400).json({ error: "bad request", message: err.message });
        return;
    }
    console.error(err);
    res.status(500).json({ error: "internal error" });
};

export function createApp(db: Db, models: Models, directories: SessionDirectories = { story: "data/stories", live: "data/live" }) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.use("/events", eventsRouter(db, directories));
    app.get(["/turns", "/review", "/escalations"], (req, res) => res.redirect(308, req.path === "/turns" ? "/events" : "/events?outcome=escalated"));
    app.get<{ session: string; key: string }>(["/review/:session/:key", "/escalations/:session/:key"], (req, res) =>
        res.redirect(308, `/events/${encodeURIComponent(req.params.session)}/${encodeURIComponent(req.params.key)}`)
    );

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    app.get("/turns/:id", (req, res) => {
        const trace = getTurn(db, req.params.id);
        if (!trace) {
            res.status(404).json({ error: "No such trace." });
            return;
        }
        res.json(trace);
    });

    app.get("/evals/runs", (req, res) => {
        const { page, search } = z
            .object({ page: z.coerce.number().int().min(1).max(10_000_000).default(1), search: z.string().trim().default("") })
            .parse(req.query);
        const size = 50;
        const rows = db
            .select({ id: turns.id, scenarioId: turns.scenarioId, startedAt: turns.startedAt, outcome: turns.outcome })
            .from(turns)
            .leftJoin(evalResults, eq(evalResults.turnId, turns.id))
            .where(
                and(
                    or(isNotNull(turns.scenarioId), isNotNull(evalResults.turnId)),
                    search ? or(like(turns.scenarioId, `%${search}%`), like(turns.id, `%${search}%`)) : undefined
                )
            )
            .orderBy(desc(turns.startedAt), desc(turns.id))
            .limit(size + 1)
            .offset((page - 1) * size)
            .all();
        res.json({ runs: rows.slice(0, size), hasNext: rows.length > size });
    });

    app.get("/evals/runs/:id", (req, res) => {
        const turn = getTurn(db, req.params.id);
        if (!turn || (turn.scenarioId === null && !db.select({ id: evalResults.turnId }).from(evalResults).where(eq(evalResults.turnId, turn.id)).get())) {
            res.status(404).json({ error: "no such eval run" });
            return;
        }
        res.json(turn);
    });

    app.get("/evals", (_req, res) => {
        res.json(
            scenarios.map(c => ({
                id: c.id,
                group: c.group,
                case: c.case,
                name: c.name,
                event: { type: c.event.type, channel: c.event.channel, actor: c.event.actor, text: c.event.text },
                expectations: c.expectations.map(e => (e.kind === "code" ? { kind: e.kind, name: e.name } : e)),
                lastResult: lastResult(db, c.id),
            }))
        );
    });

    app.post("/evals/:id/run", async (req, res) => {
        const scenario = scenarios.find(c => c.id === req.params.id);
        if (!scenario) {
            res.status(404).json({ error: "no such eval case" });
            return;
        }
        res.json(await runScenario(db, scenario, models));
    });

    app.use(onError);

    return app;
}
