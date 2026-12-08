import { readdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { Db } from "./client.ts";

export type SessionDirectories = { story: string; live: string };
const fileNames = {
    story: /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.db$/,
    live: /^[0-9a-f]{64}\.db$/,
};
export function discoverSessions(directories: SessionDirectories) {
    const sessions = new Map<string, string>();
    for (const kind of ["story", "live"] as const) {
        const directory = directories[kind];
        try {
            for (const entry of readdirSync(directory, { withFileTypes: true })) {
                if (entry.isFile() && fileNames[kind].test(entry.name)) {
                    sessions.set(`${kind}-${entry.name.slice(0, -3)}`, join(directory, entry.name));
                }
            }
        } catch (error) {
            if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
                throw error;
            }
        }
    }
    return sessions;
}

export function withSession<T>(path: string, work: (db: Db) => T) {
    const file = new Database(path, { fileMustExist: true, readonly: true });
    try {
        if (!file.prepare("select 1 from sqlite_master where type = 'table' and name = 'world_events'").get()) {
            throw new Error("Session has no event receipts.");
        }
        return work(drizzle(file));
    } finally {
        file.close();
    }
}
