export const apiUrl = process.env.API_URL ?? "http://localhost:3000";

export type Turn = {
    id: string;
    sessionId: string;
    model: string;
    promptVersion: string;
    startedAt: string;
    endedAt: string | null;
    outcome: "answered" | "flagged" | "step-limit" | "aborted" | "error" | null;
    inputTokens: number | null;
    outputTokens: number | null;
    error: string | null;
    steps: Step[];
};

export type SessionRow = {
    id: string;
    person: string;
    property: string;
    lastAt: string;
    turns: number;
    errors: number;
    warnings: number;
    cost: number | null;
};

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

export async function api<T>(path: string): Promise<T | undefined> {
    const res = await fetch(`${apiUrl}${path}`, { cache: "no-store" });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`GET ${path} answered ${res.status}`);
    return res.json();
}

export const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString("en-GB");

export const dayAndTime = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const dollars = (n: number | null | undefined) =>
    n == null ? "" : n < 0.01 ? "<$0.01" : n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export const turnCost = (turn: Turn) =>
    turn.steps.some(step => step.cost != null) ? turn.steps.reduce((sum, step) => sum + (step.cost ?? 0), 0) : null;

export const turnDurationMs = (turn: Turn) => (turn.endedAt ? Date.parse(turn.endedAt) - Date.parse(turn.startedAt) : null);

export const outcomeColour: Record<NonNullable<Turn["outcome"]>, string> = {
    answered: "text-muted-foreground",
    "step-limit": "text-amber-600 dark:text-amber-400",
    aborted: "text-amber-600 dark:text-amber-400",
    flagged: "text-destructive",
    error: "text-destructive",
};
