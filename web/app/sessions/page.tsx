import { CircleXIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { SearchBox } from "@/components/search-box";
import { api, dollars, type SessionRow } from "@/lib/api";

export const dynamic = "force-dynamic";

function since(iso: string) {
    const seconds = (Date.now() - Date.parse(iso)) / 1000;
    for (const [size, unit] of [[86400, "day"], [3600, "hour"], [60, "min"]] as const) {
        const n = Math.floor(seconds / size);
        if (n >= 1) return unit === "min" ? `${n} min` : `${n} ${unit}${n > 1 ? "s" : ""}`;
    }
    return "now";
}

function Issues({ errors, warnings }: { errors: number; warnings: number }) {
    return (
        <span className="inline-flex items-center gap-2">
            {errors > 0 && (
                <span className="inline-flex items-center gap-0.5 text-destructive" title="errors">
                    <CircleXIcon className="size-3.5" />
                    {errors}
                </span>
            )}
            {warnings > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400" title="warnings">
                    <TriangleAlertIcon className="size-3.5" />
                    {warnings}
                </span>
            )}
        </span>
    );
}

type Query = { search?: string; sort?: string; dir?: string };

function SortHeader({ label, column, query }: { label: string; column: string; query: Query }) {
    const sort = query.sort ?? "lastAt";
    const dir = query.dir ?? "desc";
    const active = sort === column;
    const next = new URLSearchParams({
        ...(query.search && { search: query.search }),
        sort: column,
        dir: active && dir === "desc" ? "asc" : "desc",
    });
    return (
        <Link href={`/sessions?${next}`} className={active ? "text-foreground" : "hover:text-foreground"}>
            {label}
            {active && (dir === "desc" ? " ↓" : " ↑")}
        </Link>
    );
}

export default async function Sessions({ searchParams }: { searchParams: Promise<Query> }) {
    const query = await searchParams;
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value) as [string, string][]);
    const sessions = (await api<SessionRow[]>(`/sessions?${params}`)) ?? [];

    return (
        <main className="page-column py-6">
            <div className="mb-2 flex items-center gap-4">
                <h1 className="text-lg font-medium">Sessions</h1>
                <SearchBox placeholder="Search person or property" />
            </div>
            {sessions.length === 0 && (
                <p className="text-sm text-muted-foreground">
                    {query.search ? "No session matches." : "No sessions yet. Send a chat message."}
                </p>
            )}
            <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                    <tr className="*:py-1 *:pr-6 *:font-normal *:last:pr-0">
                        <th>Property</th>
                        <th>Person</th>
                        <th className="w-px text-right whitespace-nowrap">
                            <SortHeader label="Turns" column="turns" query={query} />
                        </th>
                        <th className="w-px text-right whitespace-nowrap">
                            <SortHeader label="Cost" column="cost" query={query} />
                        </th>
                        <th className="w-px whitespace-nowrap">
                            <SortHeader label="Last active" column="lastAt" query={query} />
                        </th>
                        <th className="w-px" />
                    </tr>
                </thead>
                <tbody>
                    {sessions.map(session => (
                        <tr key={session.id} className="border-t *:py-1 *:pr-6 *:last:pr-0">
                            <td className="whitespace-nowrap font-medium">
                                <Link href={`/sessions/${session.id}`} className="hover:underline">
                                    {session.property}
                                </Link>
                            </td>
                            <td className="whitespace-nowrap text-muted-foreground">{session.person}</td>
                            <td className="text-right tabular-nums">{session.turns}</td>
                            <td className="text-right whitespace-nowrap tabular-nums">{dollars(session.cost)}</td>
                            <td className="whitespace-nowrap text-xs text-muted-foreground" title={session.lastAt}>
                                {since(session.lastAt)}
                            </td>
                            <td className="whitespace-nowrap">
                                <Issues errors={session.errors} warnings={session.warnings} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </main>
    );
}
