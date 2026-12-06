import { asc, isNotNull } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { cases, messages, workOrders } from "../db/schema.ts";

type StoredCase = typeof cases.$inferSelect;
type StoredMessage = typeof messages.$inferSelect;
type StoredWorkOrder = typeof workOrders.$inferSelect;

export type CaseMessage = Pick<StoredMessage, "from" | "actorId" | "name" | "body" | "sentAt">;
export type CaseWorkOrder = Omit<StoredWorkOrder, "caseId">;
export type CaseState = Omit<StoredCase, "urgency" | "rationale"> & {
    classification: Pick<StoredCase, "urgency" | "rationale">;
    messages: CaseMessage[];
    workOrders: CaseWorkOrder[];
};
export type State = { cases: CaseState[] };

const asCaseMessage = ({ from, actorId, name, body, sentAt }: StoredMessage): CaseMessage => ({ from, actorId, name, body, sentAt });
const asCaseWorkOrder = ({ caseId: _, ...order }: StoredWorkOrder): CaseWorkOrder => order;

export function readState(db: Db): State {
    const filed = db.select().from(messages).where(isNotNull(messages.caseId)).orderBy(asc(messages.id)).all();
    const raised = db.select().from(workOrders).orderBy(asc(workOrders.createdAt)).all();
    const asCaseState = ({ urgency, rationale, ...stored }: StoredCase): CaseState => ({
        ...stored,
        classification: { urgency, rationale },
        messages: filed.filter(message => message.caseId === stored.id).map(asCaseMessage),
        workOrders: raised.filter(order => order.caseId === stored.id).map(asCaseWorkOrder),
    });
    return { cases: db.select().from(cases).orderBy(asc(cases.createdAt)).all().map(asCaseState) };
}

export function writeState(db: Db, state: State) {
    for (const { classification, messages: said, workOrders: raised, ...stored } of state.cases) {
        db.insert(cases)
            .values({ ...stored, ...classification })
            .run();
        for (const message of said) {
            db.insert(messages)
                .values({ ...message, caseId: stored.id, turnId: stored.turnId })
                .run();
        }
        for (const order of raised) {
            db.insert(workOrders)
                .values({ ...order, caseId: stored.id })
                .run();
        }
    }
}
