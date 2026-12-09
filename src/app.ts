import express from "express";
import type { ErrorRequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import type { Models } from "./harness/model.ts";
import { getTurn } from "./db/turns.ts";
import { listEvalRuns } from "./db/eval-results.ts";
import type { Db } from "./db/client.ts";
import { scenarios } from "./evals/scenarios.ts";
import { lastResult, runScenario } from "./evals/run.ts";
import { casesRouter } from "./cases.ts";
import { eventsRouter } from "./events.ts";
import type { SessionDirectories } from "./db/session-files.ts";
import { eventText } from "./world/schemas.ts";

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

export function createApp(db: Db, models: Models, directories: SessionDirectories) {
    const app = express();
    app.use(express.json({ limit: "1mb" }));
    app.use("/events", eventsRouter(directories));
    app.use("/cases", casesRouter(directories));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    const runsQuery = z.object({ page: z.coerce.number().int().min(1).default(1), search: z.string().trim().default("") });

    app.get("/evals/runs", (req, res) => {
        res.json(listEvalRuns(db, runsQuery.parse(req.query)));
    });

    app.get("/evals/runs/:id", (req, res) => {
        const turn = getTurn(db, req.params.id);
        if (!turn) {
            res.status(404).json({ error: "no such eval run" });
            return;
        }
        res.json({ ...turn, text: eventText(turn.event) });
    });

    app.get("/evals", (_req, res) => {
        res.json(
            scenarios.map(c => ({
                id: c.id,
                group: c.group,
                case: c.case,
                name: c.name,
                event: { type: c.event.type, channel: c.event.channel, actor: c.event.actor, text: eventText(c.event) },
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
