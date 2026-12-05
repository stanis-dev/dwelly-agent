import Link from "next/link";
import { notFound } from "next/navigation";
import { RunSteps } from "@/components/run-steps";
import { api, clock, outcomeColour, runMs, tokens, type Run, type Step } from "@/lib/api";

export const dynamic = "force-dynamic";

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

            <RunSteps steps={run.steps} />
        </main>
    );
}
