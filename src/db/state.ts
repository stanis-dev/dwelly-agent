import { asc } from "drizzle-orm";
import type { Db } from "./client.ts";
import { cases, messages, workOrders } from "./schema.ts";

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
export type UnfiledMessage = CaseMessage & Pick<StoredMessage, "turnId">;
export type State = { cases: CaseState[]; unfiled: UnfiledMessage[] };

const asCaseMessage = ({ from, actorId, name, body, sentAt }: StoredMessage): CaseMessage => ({ from, actorId, name, body, sentAt });
const asUnfiledMessage = ({ from, actorId, name, body, sentAt, turnId }: StoredMessage): UnfiledMessage => ({ from, actorId, name, body, sentAt, turnId });
const asCaseWorkOrder = ({ caseId: _, ...order }: StoredWorkOrder): CaseWorkOrder => order;

export function readState(db: Db): State {
    const saved = db.select().from(messages).orderBy(asc(messages.id)).all();
    const filed = saved.filter(message => message.caseId !== null);
    const raised = db.select().from(workOrders).orderBy(asc(workOrders.createdAt)).all();
    const asCaseState = ({ urgency, rationale, ...stored }: StoredCase): CaseState => ({
        ...stored,
        classification: { urgency, rationale },
        messages: filed.filter(message => message.caseId === stored.id).map(asCaseMessage),
        workOrders: raised.filter(order => order.caseId === stored.id).map(asCaseWorkOrder),
    });
    return {
        cases: db.select().from(cases).orderBy(asc(cases.createdAt)).all().map(asCaseState),
        unfiled: saved.filter(message => message.caseId === null).map(asUnfiledMessage),
    };
}

const involves = (held: CaseState, actorId: string) =>
    held.reporterId === actorId || held.messages.some(message => message.actorId === actorId) || held.workOrders.some(order => order.contractorId === actorId);

export function sendersCase(state: State, senderId: string) {
    const involved = state.cases.filter(held => involves(held, senderId));
    return involved.length === 1 ? involved[0] : null;
}

export function writeState(db: Db, state: State) {
    for (const message of state.unfiled) {
        db.insert(messages)
            .values({ ...message, caseId: null })
            .run();
    }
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
