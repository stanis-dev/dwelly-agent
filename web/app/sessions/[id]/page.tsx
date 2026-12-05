import Link from "next/link";
import { notFound } from "next/navigation";
import { TurnSteps } from "@/components/turn-steps";
import { api, timeOfDay, dayAndTime, dollars, outcomeColour, turnCost, turnDurationMs, type Turn } from "@/lib/api";

export const dynamic = "force-dynamic";

const tenantMessageOf = (turn: Turn) => {
    const input = turn.steps.find(step => step.name === "messageGuard")?.input as { text?: string } | undefined;
    return input?.text ?? null;
};

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const session = await api<{ id: string; person: string; property: string; turns: Turn[] }>(`/sessions/${id}`);
    if (!session) notFound();

    return (
        <main className="page-column py-6">
            <Link href="/sessions" className="text-xs text-muted-foreground hover:text-foreground">
                ← All sessions
            </Link>
            <h1 className="mt-2 text-lg font-medium" title={`session ${session.id}`}>
                {session.property}
            </h1>
            <p className="text-xs text-muted-foreground">
                {session.person} · started {dayAndTime(session.turns[0].startedAt)}
            </p>

            {session.turns.map((turn, i) => (
                <section key={turn.id} id={turn.id} className="mt-8 scroll-mt-6 border-t pt-6">
                    <h2 className="text-sm font-medium" title={`turn ${turn.id}`}>
                        Turn {i + 1} · {timeOfDay(turn.startedAt)}
                    </h2>
                    <p className="text-xs text-muted-foreground tabular-nums">
                        <span className={turn.outcome ? outcomeColour[turn.outcome] : ""}>{turn.outcome ?? "running"}</span>
                        {turnDurationMs(turn) != null && ` · ${turnDurationMs(turn)} ms`}
                        {turnCost(turn) != null && ` · ${dollars(turnCost(turn))}`}
                        {` · ${turn.model} · prompt ${turn.promptVersion}`}
                    </p>
                    {tenantMessageOf(turn) && <p className="mt-3 text-sm">Tenant: {tenantMessageOf(turn)}</p>}
                    {turn.error && <p className="mt-2 text-sm text-destructive">{turn.error}</p>}
                    <TurnSteps steps={turn.steps} />
                </section>
            ))}
        </main>
    );
}
