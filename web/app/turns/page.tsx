import { ArrowDownIcon, ArrowUpIcon, InboxIcon } from "lucide-react";
import Link from "next/link";
import { OutcomeBadge } from "@/components/outcome-badge";
import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, dollars, TurnRows } from "@/lib/api";

export const dynamic = "force-dynamic";

function since(iso: string) {
    const seconds = (Date.now() - Date.parse(iso)) / 1000;
    for (const [size, unit] of [
        [86400, "day"],
        [3600, "hour"],
        [60, "min"],
    ] as const) {
        const n = Math.floor(seconds / size);
        if (n >= 1) {
            return unit === "min" ? `${n} min` : `${n} ${unit}${n > 1 ? "s" : ""}`;
        }
    }
    return "now";
}

type UrlQuery = { search?: string; sort?: string; dir?: string };
type Query = { search: string; sort: string; dir: string };

function SortHeader({ label, column, query }: { label: string; column: string; query: Query }) {
    const active = query.sort === column;
    const next = new URLSearchParams({ search: query.search, sort: column, dir: active && query.dir === "desc" ? "asc" : "desc" });
    const Arrow = query.dir === "desc" ? ArrowDownIcon : ArrowUpIcon;
    return (
        <Button asChild variant="ghost" className="-mx-2.5">
            <Link href={`/turns?${next}`}>
                {label}
                {active && <Arrow data-icon="inline-end" />}
            </Link>
        </Button>
    );
}

export default async function Turns({ searchParams }: { searchParams: Promise<UrlQuery> }) {
    const url = await searchParams;
    const query: Query = { search: url.search ?? "", sort: url.sort ?? "startedAt", dir: url.dir ?? "desc" };
    const turns = (await api(`/turns?${new URLSearchParams(query)}`, TurnRows)) ?? [];

    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <div className="flex items-center gap-4">
                <h1 className="text-lg font-medium">Turns</h1>
                <SearchBox placeholder="Search sender or message" />
            </div>
            {turns.length === 0 ? (
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <InboxIcon />
                        </EmptyMedia>
                        <EmptyTitle>{query.search ? "No turn matches" : "No turns yet"}</EmptyTitle>
                        <EmptyDescription>{query.search ? "Search for another sender or message." : "Run an eval to record the first turn."}</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <Table className="table-fixed">
                    <TableHeader>
                        <TableRow>
                            <TableHead className="w-40">Sender</TableHead>
                            <TableHead>Message</TableHead>
                            <TableHead className="w-32">Eval</TableHead>
                            <TableHead className="w-28">Outcome</TableHead>
                            <TableHead className="w-20 text-right">
                                <SortHeader label="Cost" column="cost" query={query} />
                            </TableHead>
                            <TableHead className="w-24">
                                <SortHeader label="When" column="startedAt" query={query} />
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {turns.map(turn => (
                            <TableRow key={turn.id}>
                                <TableCell className="truncate font-medium">
                                    <Link href={`/turns/${turn.id}`} className="underline-offset-4 hover:underline">
                                        {turn.sender ?? turn.eventType}
                                    </Link>
                                </TableCell>
                                <TableCell className="truncate text-muted-foreground" title={turn.text}>
                                    {turn.text}
                                </TableCell>
                                <TableCell className="truncate text-muted-foreground">{turn.scenarioId}</TableCell>
                                <TableCell>
                                    <OutcomeBadge outcome={turn.outcome} />
                                </TableCell>
                                <TableCell className="text-right tabular-nums">{dollars(turn.cost)}</TableCell>
                                <TableCell className="text-muted-foreground" title={turn.startedAt}>
                                    {since(turn.startedAt)}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </main>
    );
}
