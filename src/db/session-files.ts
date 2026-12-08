import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { Db } from "./client.ts";

export type SessionDirectories = { story: string; live: string };

export function discoverSessions(directories: SessionDirectories) {
    const sessions = new Map<string, string>();
    for (const kind of ["story", "live"] as const) {
        const directory = directories[kind];
        if (!existsSync(directory)) {
            continue;
        }
        for (const name of readdirSync(directory)) {
            if (name.endsWith(".db")) {
                sessions.set(`${kind}-${name.slice(0, -3)}`, join(directory, name));
            }
        }
    }
    return sessions;
}

export function withSession<T>(path: string, work: (db: Db) => T) {
    const file = new Database(path, { fileMustExist: true, readonly: true });
    try {
        return work(drizzle(file));
    } finally {
        file.close();
    }
}
