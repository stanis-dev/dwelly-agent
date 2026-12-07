import { asc, desc, eq, like, or, sql } from "drizzle-orm";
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

export const turnSorts = ["startedAt", "cost"] as const;
export const sortDirections = ["asc", "desc"] as const;

export type TurnQuery = {
    search: string;
    sort: (typeof turnSorts)[number];
    dir: (typeof sortDirections)[number];
};

const turnListLimit = 50;

export function listTurns(db: Db, { search, sort, dir }: TurnQuery) {
    const totalCost = sql<number>`coalesce((select sum(json_extract(step.value, '$.cost')) from json_each(${turns.steps}) as step), 0)`;
    const sender = sql<string | null>`json_extract(${turns.event}, '$.actor.name')`;
    const text = sql<string>`json_extract(${turns.event}, '$.text')`;
    const sortBy = { startedAt: turns.startedAt, cost: totalCost }[sort];

    return db
        .select({
            id: turns.id,
            scenarioId: turns.scenarioId,
            eventType: sql<string>`json_extract(${turns.event}, '$.type')`,
            channel: sql<string>`json_extract(${turns.event}, '$.channel')`,
            sender,
            text,
            startedAt: turns.startedAt,
            outcome: turns.outcome,
            cost: totalCost,
        })
        .from(turns)
        .where(search ? or(like(sender, `%${search}%`), like(text, `%${search}%`)) : undefined)
        .orderBy(dir === "asc" ? asc(sortBy) : desc(sortBy), desc(turns.startedAt))
        .limit(turnListLimit)
        .all();
}

export function getTurn(db: Db, turnId: string) {
    const turn = db.select().from(turns).where(eq(turns.id, turnId)).get();
    return turn && withStepsByStartTime(turn);
}
