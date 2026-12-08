import { and, desc, eq, isNotNull, like, or } from "drizzle-orm";
import type { Db } from "./client.ts";
import { evalResults, turns } from "./schema.ts";
import { withStepsByStartTime } from "./turns.ts";

export type Judged = Pick<typeof evalResults.$inferSelect, "verdicts" | "judgeCost">;

export function saveJudgedTurn(db: Db, turn: typeof turns.$inferSelect, judged: Judged) {
    db.transaction(tx => {
        tx.insert(turns).values(turn).run();
        tx.insert(evalResults)
            .values({ turnId: turn.id, ...judged })
            .run();
    });
}

export function lastJudgedTurn(db: Db, scenarioId: string) {
    const last = db
        .select({ turn: turns, verdicts: evalResults.verdicts, judgeCost: evalResults.judgeCost })
        .from(evalResults)
        .innerJoin(turns, eq(turns.id, evalResults.turnId))
        .where(eq(turns.scenarioId, scenarioId))
        .orderBy(desc(turns.startedAt))
        .limit(1)
        .get();
    return last ? { ...last, turn: withStepsByStartTime(last.turn) } : null;
}

const runsPerPage = 50;

export function listEvalRuns(db: Db, { page, search }: { page: number; search: string }) {
    const runs = db
        .select({ id: turns.id, scenarioId: turns.scenarioId, startedAt: turns.startedAt, outcome: turns.outcome })
        .from(turns)
        .where(and(isNotNull(turns.scenarioId), search ? or(like(turns.scenarioId, `%${search}%`), like(turns.id, `%${search}%`)) : undefined))
        .orderBy(desc(turns.startedAt))
        .limit(runsPerPage + 1)
        .offset((page - 1) * runsPerPage)
        .all();
    return { runs: runs.slice(0, runsPerPage), hasNext: runs.length > runsPerPage };
}
