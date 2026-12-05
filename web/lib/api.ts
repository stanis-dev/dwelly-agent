// Server components call the Express API directly; the browser goes through the /api rewrite.
export const apiUrl = process.env.API_URL ?? "http://localhost:3000";

// Mirrors src/db/schema.ts as JSON: dates arrive as ISO strings.
export type Run = {
    id: string;
    chatId: string;
    model: string;
    promptVersion: string;
    startedAt: string;
    endedAt: string | null;
    outcome: "answered" | "flagged" | "step-limit" | "aborted" | "error" | null;
    inputTokens: number | null;
    outputTokens: number | null;
    error: string | null;
};

export type Step = {
    id: number;
    kind: "model" | "tool" | "guard";
    name: string;
    input: unknown;
    output: unknown;
    error: string | null;
    finishReason: string | null;
    startedAt: string;
    durationMs: number;
    inputTokens: number | null;
    outputTokens: number | null;
};

export async function api<T>(path: string): Promise<T | undefined> {
    const res = await fetch(`${apiUrl}${path}`, { cache: "no-store" });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new Error(`GET ${path} answered ${res.status}`);
    return res.json();
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB");

export const runMs = (run: Run) => (run.endedAt ? Date.parse(run.endedAt) - Date.parse(run.startedAt) : null);

export const tokens = (input: number | null, output: number | null) =>
    input == null && output == null ? "" : `${input ?? "?"} in / ${output ?? "?"} out`;

export const outcomeColour: Record<NonNullable<Run["outcome"]>, string> = {
    answered: "text-muted-foreground",
    "step-limit": "text-amber-600 dark:text-amber-400",
    aborted: "text-amber-600 dark:text-amber-400",
    flagged: "text-destructive",
    error: "text-destructive",
};
