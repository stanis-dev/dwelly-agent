import express from "express";
import type { ErrorRequestHandler } from "express";
import { sql } from "drizzle-orm";
import { z, ZodError } from "zod";
import type { Models } from "./harness/model.ts";
import { getTurn, listTurns, sortDirections, turnSorts, type TurnQuery } from "./harness/trace.ts";
import type { Db } from "./db/client.ts";
import { scenarios } from "./evals/scenarios.ts";
import { runScenario } from "./evals/run.ts";
import { lastResult } from "./evals/results.ts";
import { createRepairDesk } from "./agent/repair-desk.ts";
import { evalWorld, fakeWorldApi } from "./evals/fake-world-api.ts";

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

export function createApp(db: Db, models: Models) {
    const evalModels = { repairDesk: createRepairDesk(models.agent, evalWorld(fakeWorldApi)), guard: models.guard, judge: models.judge };
    const app = express();
    app.use(express.json({ limit: "1mb" }));

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    const turnQuery = z.object({
        search: z.string().trim().default(""),
        sort: z.enum(turnSorts).default("startedAt"),
        dir: z.enum(sortDirections).default("desc"),
    }) satisfies z.ZodType<TurnQuery>;

    app.get("/turns", (req, res) => {
        res.json(listTurns(db, turnQuery.parse(req.query)));
    });

    app.get("/turns/:id", (req, res) => {
        const turn = getTurn(db, req.params.id);
        if (!turn) {
            res.status(404).json({ error: "no such turn" });
            return;
        }
        res.json(turn);
    });

    app.get("/evals", (_req, res) => {
        res.json(
            scenarios.map(c => ({
                id: c.id,
                group: c.group,
                name: c.name,
                event: { type: c.event.type, channel: c.event.channel, actor: c.event.actor, text: c.event.text },
                expectations: c.expectations.map(e =>
                    e.kind === "tool"
                        ? { kind: e.kind, name: e.name, tool: e.tool, params: e.params, returns: e.returns, calls: e.calls }
                        : { kind: e.kind, name: e.name }
                ),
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
        res.json(await runScenario(db, scenario, evalModels));
    });

    app.use(onError);

    return app;
}
