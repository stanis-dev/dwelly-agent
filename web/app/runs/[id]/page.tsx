import Link from "next/link";
import { notFound } from "next/navigation";
import { api, clock, outcomeColour, runMs, tokens, type Run, type Step } from "@/lib/api";

export const dynamic = "force-dynamic";

function Json({ label, value, open }: { label: string; value: unknown; open: boolean }) {
    if (value == null) return null;
    return (
        <details open={open} className="mt-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">{label}</summary>
            <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(value, null, 2)}</pre>
        </details>
    );
}

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const run = await api<Run & { steps: Step[] }>(`/runs/${id}`);
    if (!run) notFound();

    return (
        <main className="mx-auto max-w-4xl p-4">
            <Link href="/runs" className="text-xs text-muted-foreground underline">
                All runs
            </Link>
            <h1 className="mt-2 text-lg font-medium">Run at {clock(run.startedAt)}</h1>
            <p className="text-sm">
                <span className={run.outcome ? outcomeColour[run.outcome] : ""}>{run.outcome ?? "running"}</span>
                {runMs(run) != null && ` · ${runMs(run)} ms`}
                {run.inputTokens != null && ` · ${tokens(run.inputTokens, run.outputTokens)} tokens`}
            </p>
            <p className="font-mono text-xs text-muted-foreground">
                model {run.model} · prompt {run.promptVersion} · chat {run.chatId} · run {run.id}
            </p>
            {run.error && <p className="mt-2 text-sm text-destructive">{run.error}</p>}

            <ol className="mt-4 flex flex-col gap-3">
                {run.steps.map(step => (
                    <li key={step.id} className="rounded-lg border p-3">
                        <div className="flex items-baseline gap-2 text-sm">
                            <span className="font-mono text-xs uppercase text-muted-foreground">{step.kind}</span>
                            <span className="font-medium">{step.name}</span>
                            {step.finishReason && <span className="text-xs text-muted-foreground">→ {step.finishReason}</span>}
                            <span className="ml-auto text-xs text-muted-foreground">
                                {step.durationMs} ms
                                {step.inputTokens != null && ` · ${tokens(step.inputTokens, step.outputTokens)}`}
                            </span>
                        </div>
                        {step.error && <p className="mt-2 text-sm text-destructive">{step.error}</p>}
                        {/* A model step's input is the whole conversation so far, so it starts folded. */}
                        <Json label="input" value={step.input} open={step.kind === "tool"} />
                        <Json label="output" value={step.output} open />
                    </li>
                ))}
            </ol>
        </main>
    );
}
