import { ArrowDownIcon, ArrowUpIcon, InboxIcon } from "lucide-react";
import Link from "next/link";
import { SearchBox } from "@/components/search-box";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, dayAndTime, dollars, EventList, escalationLabel, outcomeLabels, sessionLabel } from "@/lib/api";
import { eventFilters, eventQueryString, type EventFilters } from "@/lib/event-filters";

export const dynamic = "force-dynamic";
const tones = { handled: "secondary", escalated: "warning", error: "destructive", unfinished: "outline", skipped: "outline" } as const;
const choices = ["all", "handled", "escalated", "error"] as const;

function SortHeader({ label, column, filters }: { label: string; column: EventFilters["sort"]; filters: EventFilters }) {
    const active = filters.sort === column;
    const Arrow = filters.dir === "desc" ? ArrowDownIcon : ArrowUpIcon;
    const query = eventQueryString({ ...filters, sort: column, dir: active && filters.dir === "desc" ? "asc" : "desc" });
    return (
        <Button asChild variant="ghost" size="sm">
            <Link href={`/events${query}`}>
                {label}
                {active && <Arrow data-icon="inline-end" />}
            </Link>
        </Button>
    );
}

export default async function EventsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const filters = eventFilters.parse(await searchParams);
    const query = eventQueryString(filters);
    const result = await api(`/events${query}`, EventList);
    if (!result) {
        throw new Error("Events are unavailable.");
    }
    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <header className="flex flex-wrap items-center gap-3">
                <h1 className="text-lg font-medium">Events</h1>
                <span className="text-sm text-muted-foreground">
                    {result.items.length} {result.items.length === 1 ? "event" : "events"}
                </span>
                <div className="ml-auto">
                    <SearchBox placeholder="Search events" />
                </div>
            </header>
            <div className="flex flex-wrap items-center gap-1" aria-label="Filter by outcome">
                {choices.map(outcome => (
                    <Button asChild key={outcome} size="sm" variant={filters.outcome === outcome ? "secondary" : "ghost"}>
                        <Link aria-current={filters.outcome === outcome ? "page" : undefined} href={`/events${eventQueryString({ ...filters, outcome })}`}>
                            {outcome === "all" ? "All" : outcomeLabels[outcome]}
                        </Link>
                    </Button>
                ))}
            </div>
            {result.unavailable.length > 0 && (
                <p role="alert" className="text-sm text-destructive">
                    Could not read: {result.unavailable.map(sessionLabel).join(", ")}.
                </p>
            )}
            {result.items.length === 0 ? (
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <InboxIcon />
                        </EmptyMedia>
                        <EmptyTitle>No matching events</EmptyTitle>
                    </EmptyHeader>
                </Empty>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Event</TableHead>
                            <TableHead>Message or reason</TableHead>
                            <TableHead>Outcome</TableHead>
                            <TableHead className="text-right">
                                <SortHeader label="Cost" column="cost" filters={filters} />
                            </TableHead>
                            <TableHead>
                                <SortHeader label="When" column="occurredAt" filters={filters} />
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {result.items.map(row => (
                            <TableRow key={row.session + "/" + row.key}>
                                <TableCell className="align-top">
                                    <Link href={`/events/${row.session}/${row.key}${query}`} className="font-medium underline-offset-4 hover:underline">
                                        {row.sender ?? row.type}
                                    </Link>
                                    <div className="text-xs text-muted-foreground" title={row.session}>
                                        {sessionLabel(row.session)}
                                        {row.nextCursor !== null && ` · ${row.nextCursor}`}
                                    </div>
                                </TableCell>
                                <TableCell className="max-w-md whitespace-normal align-top">
                                    <p className="line-clamp-3 text-sm leading-5">{row.reason ?? row.text}</p>
                                </TableCell>
                                <TableCell className="align-top">
                                    <Badge variant={tones[row.outcome]}>{outcomeLabels[row.outcome]}</Badge>
                                    {row.outcome === "escalated" && (
                                        <div className="mt-1 text-xs text-muted-foreground">
                                            {escalationLabel(row.status)}
                                            {row.guardCategory && ` · ${row.guardCategory}`}
                                        </div>
                                    )}
                                </TableCell>
                                <TableCell className="text-right align-top tabular-nums">{row.cost === null ? "—" : dollars(row.cost)}</TableCell>
                                <TableCell className="align-top text-xs text-muted-foreground" title={row.occurredAt}>
                                    {dayAndTime(row.occurredAt)}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </main>
    );
}
