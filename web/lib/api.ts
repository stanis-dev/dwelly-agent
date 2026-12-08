import { z } from "zod";

import { apiUrl } from "./api-url.ts";

const Outcome = z.enum(["handled", "flagged", "escalated", "step-limit", "error"]);

const Actor = z.object({ id: z.string(), role: z.string(), name: z.string() });

const Event = z.object({
    id: z.string(),
    type: z.string(),
    channel: z.string(),
    actor: Actor.nullable(),
    occurred_at: z.string(),
    payload: z.record(z.string(), z.unknown()),
    text: z.string(),
});

const timing = { startedAt: z.string(), durationMs: z.number() };

const MessagePart = z.looseObject({ type: z.string() });

const Message = z.object({ role: z.string(), content: z.union([z.string(), z.array(MessagePart)]) });
export type Message = z.infer<typeof Message>;

const ModelStep = z.object({
    ...timing,
    kind: z.literal("model"),
    name: z.string(),
    model: z.string(),
    input: z.array(Message),
    output: z.object({ text: z.string(), toolCalls: z.array(z.object({ tool: z.string(), input: z.unknown() })) }),
    finishReason: z.string(),
    inputTokens: z.number().nullable(),
    outputTokens: z.number().nullable(),
    cost: z.number(),
});
export type ModelStep = z.infer<typeof ModelStep>;

const ToolStep = z.object({ ...timing, kind: z.literal("tool"), name: z.string(), input: z.unknown(), output: z.unknown(), error: z.string().nullable() });
export type ToolStep = z.infer<typeof ToolStep>;

const Step = z.discriminatedUnion("kind", [ModelStep, ToolStep]);
export type Step = z.infer<typeof Step>;

export const Turn = z.object({
    id: z.string(),
    event: Event,
    scenarioId: z.string().nullable(),
    model: z.string(),
    promptVersion: z.string(),
    startedAt: z.string(),
    endedAt: z.string().nullable(),
    outcome: Outcome.nullable(),
    error: z.string().nullable(),
    steps: z.array(Step),
});
export type Turn = z.infer<typeof Turn>;
export const EvalRunHistory = z.object({ runs: z.array(Turn.pick({ id: true, scenarioId: true, startedAt: true, outcome: true })), hasNext: z.boolean() });

const EventRow = z.object({
    session: z.string(),
    key: z.string(),
    nextCursor: z.int().nullable(),
    status: z.string(),
    outcome: z.enum(["handled", "escalated", "error", "unfinished", "skipped"]),
    eventId: z.string(),
    type: z.string(),
    text: z.string(),
    sender: z.string().nullable(),
    occurredAt: z.string(),
    guardCategory: z.string().nullable(),
    reason: z.string().nullable(),
    turnId: z.string().nullable(),
    cost: z.number().nullable(),
});
export const EventList = z.object({ items: z.array(EventRow), unavailable: z.array(z.string()) });
export const EventDetails = EventRow.extend({ event: Event.extend({ cursor: z.int().optional(), sim_ms: z.int().optional() }), trace: Turn.nullable() });
export const outcomeLabels = { handled: "Handled", escalated: "Escalated", error: "Error", unfinished: "Unfinished", skipped: "Skipped" } as const;
export function escalationLabel(status: string) {
    if (status === "flagged") {
        return "Guard blocked";
    }
    return status === "unsupported" ? "Unsupported event" : "Agent escalated";
}
export const sessionLabel = (session: string) => {
    if (session === "shared") {
        return "Shared history";
    }
    const [kind, id] = session.split("-");
    return `${kind === "live" ? "Live" : "Story"} · ${id.slice(0, 8)}`;
};

const ToolCheck = z.object({
    kind: z.literal("tool"),
    name: z.string(),
    tool: z.string(),
    params: z.record(z.string(), z.unknown()),
    returns: z.record(z.string(), z.unknown()),
    calls: z.enum(["some", "only", "never"]),
});
export type ToolCheck = z.infer<typeof ToolCheck>;

const StateCheck = z.object({ kind: z.literal("state"), name: z.string(), cases: z.array(z.record(z.string(), z.unknown())) });
export type StateCheck = z.infer<typeof StateCheck>;

const Expectation = z.discriminatedUnion("kind", [StateCheck, ToolCheck, z.object({ kind: z.literal("code"), name: z.string() })]);
export type Expectation = z.infer<typeof Expectation>;

const fieldResult = { key: z.string(), got: z.unknown(), passed: z.boolean(), reason: z.string().nullable() };
const FieldVerdict = z.discriminatedUnion("side", [
    z.object({ side: z.literal("params"), ...fieldResult }),
    z.object({ side: z.literal("returns"), ...fieldResult }),
    z.object({ side: z.literal("case"), row: z.number(), ...fieldResult }),
]);
export type FieldVerdict = z.infer<typeof FieldVerdict>;

const Verdict = z.object({
    kind: z.enum(["state", "tool", "code"]),
    name: z.string(),
    passed: z.boolean(),
    reason: z.string().nullable(),
    fields: z.array(FieldVerdict),
});
export type Verdict = z.infer<typeof Verdict>;

export const EvalResult = z.object({ passed: z.boolean(), verdicts: z.array(Verdict), turn: Turn, cost: z.number() });
export type EvalResult = z.infer<typeof EvalResult>;

export const Scenarios = z.array(
    z.object({
        id: z.string(),
        group: z.string(),
        case: z.object({ id: z.string(), name: z.string() }).nullable(),
        name: z.string(),
        event: z.object({ type: z.string(), channel: z.string(), actor: Actor.nullable(), text: z.string() }),
        expectations: z.array(Expectation),
        lastResult: EvalResult.nullable(),
    })
);
export type Scenario = z.infer<typeof Scenarios>[number];

export const guardName = "message-guard";

const GuardVerdict = z.object({ flagged: z.boolean(), category: z.string(), reason: z.string() });

export function guardVerdict(step: ModelStep) {
    try {
        const verdict = GuardVerdict.safeParse(JSON.parse(step.output.text));
        return verdict.success ? verdict.data : null;
    } catch {
        return null;
    }
}

export const stepsCost = (steps: Step[]) => steps.reduce((sum, step) => sum + (step.kind === "model" ? step.cost : 0), 0);

export async function api<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S> | undefined> {
    const res = await fetch(`${apiUrl}${path}`, { cache: "no-store" });
    if (res.status === 404) {
        return undefined;
    }
    if (!res.ok) {
        throw new Error(`GET ${path} answered ${res.status}`);
    }
    return schema.parse(await res.json());
}

export const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString("en-GB");

export const dayAndTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const dollars = (n: number) => (n < 0.01 ? "<$0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD" }));

export const dollarsToThreeDigits = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 3 });

export const turnDurationMs = (turn: Turn) => (turn.endedAt ? Date.parse(turn.endedAt) - Date.parse(turn.startedAt) : null);
