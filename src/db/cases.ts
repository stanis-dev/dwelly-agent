import { eq } from "drizzle-orm";
import type { Db } from "./client.ts";
import { cases } from "./schema.ts";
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

export function saveUpdatedCase(db: Db, updated: Case, { turnId, rationale }: { turnId: string; rationale: string | null }) {
    db.update(cases)
        .set({
            title: updated.title,
            description: updated.description,
            urgency: updated.urgency,
            ...(rationale === null ? {} : { rationale }),
            status: updated.status,
            updatedAt: new Date(updated.updated_at),
        })
        .where(eq(cases.id, updated.id))
        .run();
    fileTurnMessages(db, { turnId, caseId: updated.id });
}

export const storedCase = (db: Db, caseId: string) => db.select().from(cases).where(eq(cases.id, caseId)).get() ?? null;

export const holdsCase = (db: Db, caseId: string) => storedCase(db, caseId) !== null;
