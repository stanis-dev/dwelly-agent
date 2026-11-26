import express from "express";
import type { ErrorRequestHandler } from "express";
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import type { Db } from "./db.ts";

export function createApp(db: Db) {
    const app = express();
    app.use(express.json());

    app.get("/health", (_req, res) => {
        db.get(sql`select 1`);
        res.json({ ok: true });
    });

    const onError: ErrorRequestHandler = (err, _req, res, _next) => {
        if (err instanceof ZodError) {
            res.status(400).json({ error: "bad request", issues: err.issues });
            return;
        }
        console.error(err);
        res.status(500).json({ error: "internal error" });
    };
    app.use(onError);

    return app;
}
