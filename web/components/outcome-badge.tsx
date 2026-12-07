import { Badge } from "@/components/ui/badge";
import type { Turn } from "@/lib/api";

const variants = { handled: "secondary", "step-limit": "warning", flagged: "destructive", error: "destructive" } as const;

export function OutcomeBadge({ outcome }: { outcome: Turn["outcome"] }) {
    return <Badge variant={outcome ? variants[outcome] : "outline"}>{outcome ?? "running"}</Badge>;
}
