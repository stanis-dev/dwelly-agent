import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { FinishReason, ModelMessage } from "ai";
import type { Verdict } from "../evals/scenarios.ts";
import type { ModelId } from "../harness/model.ts";
import type { Case, Event } from "../world/schemas.ts";

type Timing = { startedAt: string; durationMs: number };
type Tokens = { inputTokens: number | null; outputTokens: number | null; reasoningTokens: number | null; cost: number };

export type ModelStep = Timing &
    Tokens & {
        kind: "model";
        name: string;
        model: ModelId;
        input: ModelMessage[];
        output: { text: string; reasoning: string; toolCalls: { tool: string; input: unknown }[] };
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

export const outcomes = ["handled", "flagged", "escalated", "step-limit", "error"] as const;
export type Outcome = (typeof outcomes)[number];

export const worldEvents = sqliteTable("world_events", {
    nextCursor: integer("next_cursor").primaryKey(),
    event: text({ mode: "json" }).$type<Event>(),
    status: text({ enum: ["empty", "started", "handled", "flagged", "escalated", "unsupported", "duplicate", "skipped"] }).notNull(),
    escalationReason: text("escalation_reason"),
    guardCategory: text("guard_category"),
    turnId: text("turn_id"),
});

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
    judgeCost: real("judge_cost").notNull().default(0),
});

export const cases = sqliteTable("cases", {
    id: text().primaryKey(),
    turnId: text("turn_id").notNull(),
    reporterId: text("reporter_id"),
    title: text().notNull(),
    description: text(),
    urgency: text().$type<Case["urgency"]>(),
    rationale: text(),
    propertyId: text("property_id"),
    status: text().$type<Case["status"]>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const workOrders = sqliteTable("work_orders", {
    id: text().primaryKey(),
    caseId: text("case_id").notNull(),
    contractorId: text("contractor_id").notNull(),
    slot: text(),
    status: text().$type<"pending" | "accepted" | "declined">().notNull(),
    costEstimateGbp: real("cost_estimate_gbp"),
    landlordApproved: integer("landlord_approved", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const messages = sqliteTable("messages", {
    id: integer().primaryKey({ autoIncrement: true }),
    caseId: text("case_id"),
    turnId: text("turn_id").notNull(),
    from: text().notNull(),
    actorId: text("actor_id"),
    name: text(),
    body: text().notNull(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
});
