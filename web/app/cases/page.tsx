import { FolderOpenIcon } from "lucide-react";
import Link from "next/link";
import { latestOrder, reporterName } from "@/components/case-thread";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, CaseList, dayAndTime, sessionLabel } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function CasesPage() {
    const list = await api("/cases", CaseList);
    if (!list) {
        throw new Error("Cases are unavailable.");
    }
    const rows = list.cases;
    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <h1 className="text-lg font-medium">Cases</h1>
            {list.unreadable.map(({ session, error }) => (
                <p key={session} className="text-sm text-destructive">
                    {sessionLabel(session)} could not be read: {error}
                </p>
            ))}
            {rows.length === 0 ? (
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <FolderOpenIcon />
                        </EmptyMedia>
                        <EmptyTitle>No cases yet</EmptyTitle>
                    </EmptyHeader>
                </Empty>
            ) : (
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Case</TableHead>
                            <TableHead>Urgency</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Work order</TableHead>
                            <TableHead>Last message</TableHead>
                            <TableHead>Opened</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map(held => (
                            <TableRow key={`${held.session}/${held.id}`}>
                                <TableCell className="max-w-xs whitespace-normal align-top">
                                    <Link href={`/cases/${held.session}/${held.id}`} className="font-medium underline-offset-4 hover:underline">
                                        {held.title}
                                    </Link>
                                    <p className="text-xs text-muted-foreground">
                                        {reporterName(held)} · {sessionLabel(held.session)}
                                    </p>
                                </TableCell>
                                <TableCell className="align-top">{held.urgency && <Badge variant="outline">{held.urgency}</Badge>}</TableCell>
                                <TableCell className="align-top">
                                    <Badge variant="secondary">{held.status}</Badge>
                                </TableCell>
                                <TableCell className="align-top text-sm tabular-nums">{latestOrder(held) ?? "—"}</TableCell>
                                <TableCell className="max-w-md whitespace-normal align-top">
                                    <p className="line-clamp-2 text-sm leading-5">{held.messages.at(-1)?.body}</p>
                                </TableCell>
                                <TableCell className="align-top text-xs text-muted-foreground" title={held.createdAt}>
                                    {dayAndTime(held.createdAt)}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </main>
    );
}
