import { Badge } from "@/components/ui/badge";
import type { eventStatuses } from "@/lib/api";

const looks = {
    handled: { label: "Handled", variant: "secondary" },
    flagged: { label: "Guard blocked", variant: "warning" },
    escalated: { label: "Agent escalated", variant: "warning" },
    unsupported: { label: "Unsupported", variant: "warning" },
    started: { label: "Error", variant: "destructive" },
    skipped: { label: "Skipped", variant: "outline" },
} as const;

export function EventStatusBadge({ status }: { status: (typeof eventStatuses)[number] }) {
    const { label, variant } = looks[status];
    return <Badge variant={variant}>{label}</Badge>;
}
