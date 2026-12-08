import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IncomingEvent } from "@/components/incoming-event";
import { TurnSteps } from "@/components/turn-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api, dayAndTime, EventDetails, outcomeLabels, escalationLabel, sessionLabel } from "@/lib/api";

import { eventFilters, eventQueryString } from "@/lib/event-filters";

export const dynamic = "force-dynamic";

export default async function EventPage({
    params,
    searchParams,
}: {
    params: Promise<{ session: string; key: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const { session, key } = await params;
    const path = `/events/${encodeURIComponent(session)}/${encodeURIComponent(key)}`;
    const back = "/events" + eventQueryString(eventFilters.parse(await searchParams));
    const item = await api(path, EventDetails);
    if (!item) {
        notFound();
    }

    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <Button asChild size="sm" variant="ghost" className="-ml-2 self-start">
                <Link href={back}>
                    <ArrowLeftIcon data-icon="inline-start" />
                    Back to events
                </Link>
            </Button>
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                        <h1 className="text-lg font-medium">{item.sender ?? item.type}</h1>
                        <Badge variant="secondary">{outcomeLabels[item.outcome]}</Badge>
                        {item.outcome === "escalated" && <Badge variant="warning">{escalationLabel(item.status)}</Badge>}
                        {item.guardCategory && <Badge variant="destructive">{item.guardCategory}</Badge>}
                    </div>
                    <p className="break-all text-xs text-muted-foreground">
                        {item.session === "shared" ? sessionLabel(item.session) : item.session}
                        {item.nextCursor !== null && ` · Cursor ${item.nextCursor}`} · {dayAndTime(item.occurredAt)}
                    </p>
                </div>
            </header>
            {item.reason && <p className="text-sm">{item.reason}</p>}
            <IncomingEvent event={item.event} />
            <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Original event</summary>
                <pre className="mt-3 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(item.event, null, 2)}</pre>
            </details>
            {item.trace ? <TurnSteps turn={item.trace} /> : <p className="text-sm text-muted-foreground">This event has no recorded turn.</p>}
        </main>
    );
}
