import { eq, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { turns, type Step } from "./schema.ts";

type StartedTurn = Pick<typeof turns.$inferInsert, "id" | "event" | "scenarioId" | "model" | "promptVersion">;
type TurnEnd = Pick<typeof turns.$inferInsert, "outcome" | "error">;

export function saveStartedTurn(db: Db, started: StartedTurn) {
    db.insert(turns)
        .values({ ...started, startedAt: new Date() })
        .run();
}

export function saveStep(db: Db, turnId: string, step: Step) {
    db.update(turns)
        .set({ steps: sql`json_insert(${turns.steps}, '$[#]', json(${JSON.stringify(step)}))` })
        .where(eq(turns.id, turnId))
        .run();
}

export function saveEndedTurn(db: Db, turnId: string, end: TurnEnd) {
    db.update(turns)
        .set({ endedAt: new Date(), ...end })
        .where(eq(turns.id, turnId))
        .run();
}

export const withStepsByStartTime = (turn: typeof turns.$inferSelect) => ({
    ...turn,
    steps: turn.steps.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt)),
});

export function getTurn(db: Db, turnId: string) {
    const turn = db.select().from(turns).where(eq(turns.id, turnId)).get();
    return turn && withStepsByStartTime(turn);
}
