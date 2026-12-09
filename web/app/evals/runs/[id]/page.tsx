import { ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IncomingEvent } from "@/components/incoming-event";
import { OutcomeBadge } from "@/components/outcome-badge";
import { TurnSteps } from "@/components/turn-steps";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api, dayAndTime, EvalRun, turnDurationMs } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function EvalRunPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const turn = await api(`/evals/runs/${encodeURIComponent(id)}`, EvalRun);
    if (!turn) {
        notFound();
    }

    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <Button asChild variant="ghost" size="sm" className="-ml-2 self-start">
                <Link href="/evals/runs">
                    <ArrowLeftIcon data-icon="inline-start" />
                    Run history
                </Link>
            </Button>
            <header className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                    <h1 className="text-lg font-medium" title={`turn ${turn.id}`}>
                        {turn.event.actor?.name ?? turn.event.type}
                    </h1>
                    <OutcomeBadge outcome={turn.outcome} />
                </div>
                <p className="text-xs text-muted-foreground tabular-nums">
                    {dayAndTime(turn.startedAt)}
                    {turn.scenarioId && ` · eval ${turn.scenarioId}`}
                    {turnDurationMs(turn) != null && ` · ${turnDurationMs(turn)} ms`}
                    {` · ${turn.model} · prompt ${turn.promptVersion}`}
                </p>
            </header>
            <IncomingEvent event={{ ...turn.event, text: turn.text }} />
            {turn.error && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertTitle>Turn failed</AlertTitle>
                    <AlertDescription>{turn.error}</AlertDescription>
                </Alert>
            )}
            <TurnSteps turn={turn} />
        </main>
    );
}
