import { Router } from "express";
import { sessionCases } from "./db/case-history.ts";
import { discoverSessions, withSession, type SessionDirectories } from "./db/session-files.ts";
import { getTurn } from "./db/turns.ts";

export function casesRouter(directories: SessionDirectories) {
    const router = Router();

    router.get("/", (_req, res) => {
        const read = [...discoverSessions(directories)].map(([session, path]) => {
            try {
                return { session, cases: withSession(path, db => sessionCases(db).map(held => Object.assign(held, { session }))) };
            } catch (error) {
                return { session, cases: [], error: error instanceof Error ? error.message : String(error) };
            }
        });
        res.json({
            cases: read.flatMap(({ cases }) => cases).toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
            unreadable: read.flatMap(({ session, error }) => (error === undefined ? [] : [{ session, error }])),
        });
    });

    router.get("/:session/:id", (req, res) => {
        const path = discoverSessions(directories).get(req.params.session);
        const found =
            path &&
            withSession(path, db => {
                const held = sessionCases(db).find(stored => stored.id === req.params.id);
                const turnIds = held && new Set([held.turnId, ...held.messages.map(message => message.turnId)]);
                return held && Object.assign(held, { turns: [...(turnIds ?? [])].flatMap(turnId => getTurn(db, turnId) ?? []) });
            });
        if (!found) {
            res.status(404).json({ error: "No such case." });
            return;
        }
        res.json(Object.assign(found, { session: req.params.session }));
    });

    return router;
}
