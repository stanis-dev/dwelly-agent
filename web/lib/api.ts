export const apiUrl = process.env.API_URL ?? "http://localhost:3000";

export type Event = {
    id: string;
    type: string;
    channel: string;
    actor: { id: string; role: string; name: string } | null;
    occurred_at: string;
    payload: Record<string, unknown>;
    text: string;
};

export type Turn = {
    id: string;
    event: Event;
    scenarioId: string | null;
    model: string;
    promptVersion: string;
    startedAt: string;
    endedAt: string | null;
    outcome: "handled" | "flagged" | "step-limit" | "error" | null;
    error: string | null;
    steps: Step[];
};

export type TurnRow = {
    id: string;
    scenarioId: string | null;
    eventType: string;
    channel: string;
    sender: string | null;
    text: string;
    startedAt: string;
    outcome: Turn["outcome"];
    cost: number;
};

type Timing = { startedAt: string; durationMs: number };
type Tokens = { inputTokens: number | null; outputTokens: number | null; cost: number };

export type MessagePart = { type: string } & Record<string, unknown>;
export type Message = { role: string; content: string | MessagePart[] };

export type ModelStep = Timing &
    Tokens & {
        kind: "model";
        name: string;
        model: string;
        input: Message[];
        output: { text: string; toolCalls: { tool: string; input: unknown }[] };
        finishReason: string;
    };
export type ToolStep = Timing & { kind: "tool"; name: string; input: unknown; output: unknown; error: string | null };
export type Step = ModelStep | ToolStep;

export const guardName = "message-guard";

export type GuardVerdict = { flagged: boolean; category: string; reason: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function guardVerdict(step: ModelStep): GuardVerdict | null {
    try {
        const verdict: unknown = JSON.parse(step.output.text);
        return isRecord(verdict) && typeof verdict.flagged === "boolean" && typeof verdict.category === "string" && typeof verdict.reason === "string"
            ? { flagged: verdict.flagged, category: verdict.category, reason: verdict.reason }
            : null;
    } catch {
        return null;
    }
}

export const stepsCost = (steps: Step[]) => steps.reduce((sum, step) => sum + (step.kind === "model" ? step.cost : 0), 0);

export async function api<T>(path: string): Promise<T | undefined> {
    const res = await fetch(`${apiUrl}${path}`, { cache: "no-store" });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`GET ${path} answered ${res.status}`);
    return res.json();
}

export const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString("en-GB");

export const dayAndTime = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const dollars = (n: number) =>
    n < 0.01 ? "<$0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export const turnDurationMs = (turn: Turn) => (turn.endedAt ? Date.parse(turn.endedAt) - Date.parse(turn.startedAt) : null);

export const outcomeColour: Record<NonNullable<Turn["outcome"]>, string> = {
    handled: "text-muted-foreground",
    "step-limit": "text-amber-600 dark:text-amber-400",
    flagged: "text-destructive",
    error: "text-destructive",
};
