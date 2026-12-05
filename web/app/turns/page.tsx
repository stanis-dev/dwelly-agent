import Link from "next/link";
import { SearchBox } from "@/components/search-box";
import { api, dollars, outcomeColour, type TurnRow } from "@/lib/api";

export const dynamic = "force-dynamic";

function since(iso: string) {
    const seconds = (Date.now() - Date.parse(iso)) / 1000;
    for (const [size, unit] of [[86400, "day"], [3600, "hour"], [60, "min"]] as const) {
        const n = Math.floor(seconds / size);
        if (n >= 1) return unit === "min" ? `${n} min` : `${n} ${unit}${n > 1 ? "s" : ""}`;
    }
    return "now";
}

type Query = { search?: string; sort?: string; dir?: string };

function SortHeader({ label, column, query }: { label: string; column: string; query: Query }) {
    const sort = query.sort ?? "startedAt";
    const dir = query.dir ?? "desc";
    const active = sort === column;
    const next = new URLSearchParams({
        ...(query.search && { search: query.search }),
        sort: column,
        dir: active && dir === "desc" ? "asc" : "desc",
    });
    return (
        <Link href={`/turns?${next}`} className={active ? "text-foreground" : "hover:text-foreground"}>
            {label}
            {active && (dir === "desc" ? " ↓" : " ↑")}
        </Link>
    );
}

export default async function Turns({ searchParams }: { searchParams: Promise<Query> }) {
    const query = await searchParams;
    const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value) as [string, string][]);
    const turns = (await api<TurnRow[]>(`/turns?${params}`)) ?? [];

    return (
        <main className="page-column py-6">
            <div className="mb-2 flex items-center gap-4">
                <h1 className="text-lg font-medium">Turns</h1>
                <SearchBox placeholder="Search sender or message" />
            </div>
            {turns.length === 0 && (
                <p className="text-sm text-muted-foreground">{query.search ? "No turn matches." : "No turns yet. Run an eval."}</p>
            )}
            <table className="w-full table-fixed text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                    <tr className="*:py-1 *:pr-6 *:font-normal *:last:pr-0">
                        <th className="w-40">Sender</th>
                        <th>Message</th>
                        <th className="w-28">Eval</th>
                        <th className="w-24">Outcome</th>
                        <th className="w-20 text-right">
                            <SortHeader label="Cost" column="cost" query={query} />
                        </th>
                        <th className="w-20">
                            <SortHeader label="When" column="startedAt" query={query} />
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {turns.map(turn => (
                        <tr key={turn.id} className="border-t *:py-1 *:pr-6 *:last:pr-0">
                            <td className="truncate font-medium">
                                <Link href={`/turns/${turn.id}`} className="hover:underline">
                                    {turn.sender ?? turn.eventType}
                                </Link>
                            </td>
                            <td className="truncate text-muted-foreground" title={turn.text ?? undefined}>
                                {turn.text ?? turn.eventType}
                            </td>
                            <td className="truncate text-xs text-muted-foreground">{turn.scenarioId}</td>
                            <td className={`text-xs ${turn.outcome ? outcomeColour[turn.outcome] : ""}`}>{turn.outcome ?? "running"}</td>
                            <td className="text-right whitespace-nowrap tabular-nums">{dollars(turn.cost)}</td>
                            <td className="whitespace-nowrap text-xs text-muted-foreground" title={turn.startedAt}>
                                {since(turn.startedAt)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </main>
    );
}
