import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseThread, reporterName } from "@/components/case-thread";
import { Button } from "@/components/ui/button";
import { api, CaseDetails, dayAndTime, sessionLabel } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ session: string; id: string }> }) {
    const { session, id } = await params;
    const held = await api(`/cases/${encodeURIComponent(session)}/${encodeURIComponent(id)}`, CaseDetails);
    if (!held) {
        notFound();
    }
    return (
        <main className="page-column flex flex-col gap-4 py-6">
            <Button asChild size="sm" variant="ghost" className="-ml-2 self-start">
                <Link href="/cases">
                    <ArrowLeftIcon data-icon="inline-start" />
                    All cases
                </Link>
            </Button>
            <p className="text-xs text-muted-foreground tabular-nums">
                {reporterName(held)} · {sessionLabel(session)} · opened {dayAndTime(held.createdAt)}
            </p>
            <CaseThread held={held} session={session} turnId={null} turns={held.turns} title={<h1 className="text-lg font-medium">{held.title}</h1>} />
        </main>
    );
}
