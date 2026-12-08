import type { Db } from "../db/client.ts";
import { saveUpdatedCase, storedCase } from "../db/cases.ts";
import { saveOrderDecision } from "../db/work-orders.ts";
import type { World } from "../world/client.ts";
import type { Event } from "../world/schemas.ts";

export async function applyOrderDecision(db: Db, world: World, { event, turnId }: { event: Event; turnId: string }) {
    const decided = saveOrderDecision(db, event);
    if (decided?.status !== "accepted" || storedCase(db, decided.caseId)?.status !== "open") {
        return;
    }
    const updated = await world.updateCase(decided.caseId, { status: "in_progress" });
    saveUpdatedCase(db, updated, { turnId, rationale: null });
}
