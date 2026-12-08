import { realpathSync } from "node:fs";
import { Router } from "express";
import { z } from "zod";
import type { Db } from "./db/client.ts";
import { actualTraces, sourceEvents, type EventRecord } from "./db/events.ts";
import { discoverSessions, withSession, type SessionDirectories } from "./db/session-files.ts";
import { getTurn } from "./db/turns.ts";

const querySchema = z.object({
    outcome: z.enum(["all", "handled", "escalated", "error", "skipped", "unfinished"]).default("all"),
    search: z.string().trim().default(""),
    sort: z.enum(["occurredAt", "startedAt", "cost"]).default("occurredAt"),
    dir: z.enum(["asc", "desc"]).default("desc"),
});

function collect(db: Db, paths: Map<string, string>) {
    const records: EventRecord[] = [];
    const unavailable: string[] = [];
    const sharedPath = db.$client.name === ":memory:" ? null : realpathSync(db.$client.name);
    const shared = actualTraces(db);
    const sharedTraces = new Map(shared.map(t => [t.id, t]));
    let sharedIsSession = false;
    for (const [session, path] of paths) {
        try {
            if (realpathSync(path) === sharedPath) {
                sharedIsSession = true;
            }
            const rows = withSession(path, source => sourceEvents(source, session, { sharedTraces }));
            for (const row of rows) {
                records.push(row);
            }
        } catch (error) {
            console.error(`Cannot read event session ${session}`, error);
            unavailable.push(session);
        }
    }
    if (!sharedIsSession) {
        const copied = new Set(records.flatMap(row => (row.turnId ? [row.turnId] : [])));
        for (const row of sourceEvents(db, "shared", { copied, traces: shared })) {
            records.push(row);
        }
    }
    return { records, unavailable };
}

export function eventsRouter(db: Db, directories: SessionDirectories) {
    const router = Router();
    router.get("/", (req, res) => {
        const query = querySchema.parse(req.query);
        const { records, unavailable } = collect(db, discoverSessions(directories));
        const search = query.search.toLowerCase();
        const items = records
            .filter(
                row =>
                    (query.outcome === "all" || row.outcome === query.outcome) &&
                    (!search ||
                        [row.sender, row.text, row.type, row.reason, row.guardCategory, row.eventId, row.session].some(value =>
                            value?.toLowerCase().includes(search)
                        ))
            )
            .map(({ event: _, ...summary }) => summary);
        const direction = query.dir === "asc" ? 1 : -1;
        items.sort((a, b) => {
            const time = Date.parse(a.occurredAt) - Date.parse(b.occurredAt);
            const cost = query.sort === "cost" ? (a.cost ?? 0) - (b.cost ?? 0) : 0;
            return direction * (cost || time) || a.session.localeCompare(b.session) || a.key.localeCompare(b.key);
        });
        res.json({ items, unavailable });
    });

    router.get("/:session/:key", (req, res) => {
        const { session, key } = req.params;
        const paths = discoverSessions(directories);
        const { records } = collect(db, paths);
        const exact = records.find(row => row.session === session && row.key === key);
        const row = exact ?? (session === "trace" || session === "shared" ? records.find(it => it.turnId === key) : undefined);
        if (!row) {
            res.status(404).json({ error: "No such event." });
            return;
        }
        const path = paths.get(row.session);
        const traceId = row.turnId;
        let trace;
        if (traceId) {
            trace = path ? withSession(path, source => getTurn(source, traceId)) : undefined;
            trace ??= getTurn(db, traceId);
        }
        res.json({ ...row, trace: trace ?? null });
    });
    return router;
}
