import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// One row per /chat call: what the agent did to produce one reply.
export const runs = sqliteTable("runs", {
    id: text().primaryKey(),
    chatId: text("chat_id").notNull(),
    model: text().notNull(),
    // First 8 hex chars of the system prompt's sha256, so runs show which prompt they ran on.
    promptVersion: text("prompt_version").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
    outcome: text({ enum: ["answered", "flagged", "step-limit", "aborted", "error"] }),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    error: text(),
});

// One row per model call or tool call inside a run. Read them in startedAt order.
export const steps = sqliteTable("steps", {
    id: integer().primaryKey({ autoIncrement: true }),
    runId: text("run_id")
        .notNull()
        .references(() => runs.id),
    kind: text({ enum: ["model", "tool", "guard"] }).notNull(),
    // Model id for model steps, tool name for tool steps, rule name for guard steps.
    name: text().notNull(),
    input: text({ mode: "json" }),
    output: text({ mode: "json" }),
    error: text(),
    finishReason: text("finish_reason"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
});
