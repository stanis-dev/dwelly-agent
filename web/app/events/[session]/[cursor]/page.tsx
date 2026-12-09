import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseThread } from "@/components/case-thread";
import { EventStatusBadge } from "@/components/event-status-badge";
import { IncomingEvent } from "@/components/incoming-event";
import { TurnSteps } from "@/components/turn-steps";
import { Button } from "@/components/ui/button";
import { api, dayAndTime, EventDetails, sessionLabel } from "@/lib/api";
import { eventFilters, eventQueryString } from "@/lib/event-filters";

export const dynamic = "force-dynamic";

export default async function EventPage({
    params,
    searchParams,
}: {
    params: Promise<{ session: string; cursor: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const { session, cursor } = await params;
    const back = "/events" + eventQueryString(eventFilters.parse(await searchParams));
    const item = await api(`/events/${encodeURIComponent(session)}/${encodeURIComponent(cursor)}`, EventDetails);
    if (!item) {
        notFound();
    }
    const { turnId } = item;

    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <Button asChild size="sm" variant="ghost" className="-ml-2 self-start">
                <Link href={back}>
                    <ArrowLeftIcon data-icon="inline-start" />
                    All events
                </Link>
            </Button>
            <header className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                    <h1 className="text-lg font-medium">{item.sender ?? item.type}</h1>
                    <EventStatusBadge status={item.status} />
                </div>
                <p className="text-xs text-muted-foreground tabular-nums" title={item.session}>
                    {sessionLabel(item.session)} · cursor {item.nextCursor} · {dayAndTime(item.occurredAt)}
                </p>
            </header>
            {item.reason && (
                <p className="text-sm">
                    {item.guardCategory && <span className="text-muted-foreground">{item.guardCategory}: </span>}
                    {item.reason}
                </p>
            )}
            <IncomingEvent event={{ ...item.event, text: item.text }} />
            {turnId &&
                item.cases.map(held => (
                    <CaseThread
                        key={held.id}
                        held={held}
                        session={session}
                        turnId={turnId}
                        turns={[]}
                        title={
                            <Link href={`/cases/${session}/${held.id}`} className="text-sm font-medium underline-offset-4 hover:underline">
                                {held.title}
                            </Link>
                        }
                    />
                ))}
            {item.trace && <TurnSteps turn={item.trace} />}
        </main>
    );
}
