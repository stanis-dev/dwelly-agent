import { z } from "zod";

export const eventFilters = z.object({
    outcome: z.enum(["all", "handled", "escalated", "error", "skipped", "unfinished"]).catch("all"),
    search: z.string().catch(""),
    sort: z.enum(["occurredAt", "cost"]).catch("occurredAt"),
    dir: z.enum(["asc", "desc"]).catch("desc"),
});
export type EventFilters = z.infer<typeof eventFilters>;

export function eventQueryString(filters: EventFilters) {
    const params = new URLSearchParams();
    if (filters.outcome !== "all") {
        params.set("outcome", filters.outcome);
    }
    if (filters.search) {
        params.set("search", filters.search);
    }
    if (filters.sort !== "occurredAt") {
        params.set("sort", filters.sort);
    }
    if (filters.dir !== "desc") {
        params.set("dir", filters.dir);
    }
    return params.size ? `?${params}` : "";
}
