import { redirect } from "next/navigation";
import { api, EventDetails } from "@/lib/api";

export default async function OldTurnLink({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const event = await api(`/events/trace/${encodeURIComponent(id)}`, EventDetails);
    redirect(event ? `/events/${event.session}/${event.key}` : `/evals/runs/${encodeURIComponent(id)}`);
}
