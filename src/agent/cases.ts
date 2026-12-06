import type { Db } from "../db/client.ts";
import { cases } from "../db/schema.ts";
import type { Case } from "../world/schemas.ts";
import { fileTurnMessages } from "./messages.ts";

export type CaseOpening = { turnId: string; reporterId: string | null };

export function saveOpenedCase(db: Db, opened: Case, { turnId, reporterId, rationale }: CaseOpening & { rationale: string }) {
    db.insert(cases)
        .values({
            id: opened.id,
            turnId,
            reporterId,
            title: opened.title,
            description: opened.description,
            urgency: opened.urgency,
            rationale,
            propertyId: opened.property_id,
            status: opened.status,
            createdAt: new Date(opened.created_at),
            updatedAt: new Date(opened.updated_at),
        })
        .run();
    fileTurnMessages(db, { turnId, caseId: opened.id });
}
