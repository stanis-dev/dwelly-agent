import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { FinishReason, ModelMessage } from "ai";
import type { Verdict } from "../evals/scenarios.ts";
import type { ModelId } from "../harness/model.ts";
import type { Event } from "../world/schemas.ts";

type Timing = { startedAt: string; durationMs: number };
type Tokens = { inputTokens: number | null; outputTokens: number | null; cost: number };

export type ModelStep = Timing &
    Tokens & {
        kind: "model";
        name: string;
        model: ModelId;
        input: ModelMessage[];
        output: { text: string; toolCalls: { tool: string; input: unknown }[] };
        finishReason: FinishReason;
    };

export type ToolStep = Timing & {
    kind: "tool";
    name: string;
    input: unknown;
    output: unknown;
    error: string | null;
};

export type Step = ModelStep | ToolStep;

export const outcomes = ["handled", "flagged", "step-limit", "error"] as const;
export type Outcome = (typeof outcomes)[number];

export const turns = sqliteTable("turns", {
    id: text().primaryKey(),
    event: text({ mode: "json" }).$type<Event>().notNull(),
    scenarioId: text("scenario_id"),
    model: text().$type<ModelId>().notNull(),
    promptVersion: text("prompt_version").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    outcome: text({ enum: outcomes }),
    error: text(),
    steps: text({ mode: "json" })
        .$type<Step[]>()
        .notNull()
        .default(sql`'[]'`),
});

export const evalResults = sqliteTable("eval_results", {
    turnId: text("turn_id")
        .primaryKey()
        .references(() => turns.id),
    verdicts: text({ mode: "json" }).$type<Verdict[]>().notNull(),
});
