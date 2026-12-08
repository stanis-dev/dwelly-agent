import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { OutcomeBadge } from "@/components/outcome-badge";
import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, dayAndTime, EvalRunHistory } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function RunHistory({ searchParams }: { searchParams: Promise<{ page?: string; search?: string }> }) {
    const url = await searchParams;
    const page = z.coerce.number().int().min(1).catch(1).parse(url.page);
    const search = url.search ?? "";
    const query = (n: number) => new URLSearchParams({ page: String(n), search }).toString();
    const history = await api(`/evals/runs?${query(page)}`, EvalRunHistory);
    if (!history) {
        throw new Error("Eval history is unavailable.");
    }
    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <Button asChild variant="ghost" size="sm" className="-ml-2 self-start">
                <Link href="/evals">
                    <ArrowLeftIcon data-icon="inline-start" />
                    All evals
                </Link>
            </Button>
            <header className="flex flex-wrap items-center gap-4">
                <h1 className="text-lg font-medium">Eval run history</h1>
                <SearchBox placeholder="Search scenario or run ID" />
            </header>
            {history.runs.length ? (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Scenario</TableHead>
                            <TableHead>Outcome</TableHead>
                            <TableHead>When</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {history.runs.map(run => (
                            <TableRow key={run.id}>
                                <TableCell>
                                    <Link href={`/evals/runs/${run.id}`} className="underline-offset-4 hover:underline">
                                        {run.scenarioId ?? run.id}
                                    </Link>
                                </TableCell>
                                <TableCell>
                                    <OutcomeBadge outcome={run.outcome} />
                                </TableCell>
                                <TableCell title={run.startedAt}>{dayAndTime(run.startedAt)}</TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            ) : (
                <p className="text-sm text-muted-foreground">No matching eval runs</p>
            )}
            {(page > 1 || history.hasNext) && (
                <div className="flex items-center gap-3">
                    {page > 1 && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/evals/runs?${query(page - 1)}`}>Previous</Link>
                        </Button>
                    )}
                    <span className="text-sm text-muted-foreground">Page {page}</span>
                    {history.hasNext && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/evals/runs?${query(page + 1)}`}>Next</Link>
                        </Button>
                    )}
                </div>
            )}
        </main>
    );
}
