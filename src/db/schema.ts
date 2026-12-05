import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export type Step = {
    kind: "model" | "tool" | "guard";
    name: string;
    input: unknown;
    output: unknown;
    error: string | null;
    finishReason?: string;
    startedAt: string;
    durationMs: number;
    inputTokens?: number;
    outputTokens?: number;
    cost?: number;
};

export const people = sqliteTable("people", {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
});

export const properties = sqliteTable("properties", {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
});

export const sessions = sqliteTable("sessions", {
    id: text().primaryKey(),
    personId: integer("person_id")
        .notNull()
        .references(() => people.id),
    propertyId: integer("property_id")
        .notNull()
        .references(() => properties.id),
});

export const turns = sqliteTable("turns", {
    id: text().primaryKey(),
    sessionId: text("session_id").notNull(),
    model: text().notNull(),
    promptVersion: text("prompt_version").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    outcome: text({ enum: ["answered", "flagged", "step-limit", "aborted", "error"] }),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    error: text(),
    steps: text({ mode: "json" }).$type<Step[]>().notNull().default(sql`'[]'`),
});
