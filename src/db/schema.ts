import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { Event } from "../world/schemas.ts";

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

export const turns = sqliteTable("turns", {
    id: text().primaryKey(),
    event: text({ mode: "json" }).$type<Event>().notNull(),
    scenarioId: text("scenario_id"),
    model: text().notNull(),
    promptVersion: text("prompt_version").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    outcome: text({ enum: ["handled", "flagged", "step-limit", "aborted", "error"] }),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    error: text(),
    steps: text({ mode: "json" }).$type<Step[]>().notNull().default(sql`'[]'`),
});
