import Link from "next/link";
import { notFound } from "next/navigation";
import { IncomingEvent } from "@/components/incoming-event";
import { TurnSteps } from "@/components/turn-steps";
import { api, dayAndTime, dollars, outcomeColour, turnCost, turnDurationMs, type Turn } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function TurnPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const turn = await api<Turn & { text: string }>(`/turns/${id}`);
    if (!turn) notFound();

    return (
        <main className="page-column py-6">
            <Link href="/turns" className="text-xs text-muted-foreground hover:text-foreground">
                ← All turns
            </Link>
            <h1 className="mt-2 text-lg font-medium" title={`turn ${turn.id}`}>
                {turn.event.actor?.name ?? turn.event.type}
            </h1>
            <p className="text-xs text-muted-foreground tabular-nums">
                {dayAndTime(turn.startedAt)}
                {turn.scenarioId && ` · eval ${turn.scenarioId}`}
                {" · "}
                <span className={turn.outcome ? outcomeColour[turn.outcome] : ""}>{turn.outcome ?? "running"}</span>
                {turnDurationMs(turn) != null && ` · ${turnDurationMs(turn)} ms`}
                {turnCost(turn) != null && ` · ${dollars(turnCost(turn))}`}
                {` · ${turn.model} · prompt ${turn.promptVersion}`}
            </p>
            <IncomingEvent event={{ ...turn.event, text: turn.text }} />
            {turn.error && <p className="mt-3 text-sm text-destructive">{turn.error}</p>}
            <TurnSteps steps={turn.steps} />
        </main>
    );
}
