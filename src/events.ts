import { Router } from "express";
import { z } from "zod";
import { turnCases } from "./db/case-history.ts";
import { sessionEvents } from "./db/events.ts";
import { discoverSessions, withSession, type SessionDirectories } from "./db/session-files.ts";
import { getTurn } from "./db/turns.ts";

const outcomes = { handled: ["handled"], escalated: ["flagged", "escalated", "unsupported"], error: ["started", "skipped"] } as const;

const listQuery = z.object({
    outcome: z.enum(["all", "handled", "escalated", "error"]).default("all"),
    search: z.string().trim().toLowerCase().default(""),
    sort: z.enum(["occurredAt", "cost"]).default("occurredAt"),
    dir: z.enum(["asc", "desc"]).default("desc"),
});

export function eventsRouter(directories: SessionDirectories) {
    const router = Router();

    router.get("/", (req, res) => {
        const { outcome, search, sort, dir } = listQuery.parse(req.query);
        const statuses: readonly string[] | null = outcome === "all" ? null : outcomes[outcome];
        const direction = dir === "asc" ? 1 : -1;
        const rows = [...discoverSessions(directories)]
            .flatMap(([session, path]) => withSession(path, db => sessionEvents(db, session)))
            .filter(
                row =>
                    (!statuses || statuses.includes(row.status)) &&
                    (!search || [row.sender, row.text, row.type, row.reason, row.guardCategory].some(value => value?.toLowerCase().includes(search)))
            )
            .map(({ event: _, ...row }) => row)
            .toSorted((a, b) =>
                sort === "cost" ? direction * ((a.cost ?? 0) - (b.cost ?? 0)) : direction * (Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
            );
        res.json(rows);
    });

    router.get("/:session/:cursor", (req, res) => {
        const { session, cursor } = req.params;
        const path = discoverSessions(directories).get(session);
        const found =
            path &&
            withSession(path, db => {
                const row = sessionEvents(db, session).find(it => String(it.nextCursor) === cursor);
                return (
                    row && {
                        ...row,
                        trace: row.turnId ? (getTurn(db, row.turnId) ?? null) : null,
                        cases: row.turnId ? turnCases(db, { turnId: row.turnId, event: row.event }) : [],
                    }
                );
            });
        if (!found) {
            res.status(404).json({ error: "No such event." });
            return;
        }
        res.json(found);
    });

    return router;
}
