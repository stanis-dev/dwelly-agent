import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { evalResults, turns } from "../db/schema.ts";
import { getTurn } from "../harness/trace.ts";
import type { Turn, Verdict } from "./scenarios.ts";

export const evalResult = (turn: Turn, verdicts: Verdict[]) => ({ passed: verdicts.every(v => v.passed), verdicts, turn });

export type EvalResult = ReturnType<typeof evalResult>;

export function saveVerdicts(db: Db, turn: Turn, verdicts: Verdict[]) {
    db.insert(evalResults).values({ turnId: turn.id, verdicts }).run();
    return evalResult(turn, verdicts);
}

export function lastResult(db: Db, scenarioId: string) {
    const row = db
        .select({ turnId: evalResults.turnId, verdicts: evalResults.verdicts })
        .from(evalResults)
        .innerJoin(turns, eq(turns.id, evalResults.turnId))
        .where(eq(turns.scenarioId, scenarioId))
        .orderBy(desc(turns.startedAt))
        .limit(1)
        .get();
    const turn = row && getTurn(db, row.turnId);
    return row && turn ? evalResult(turn, row.verdicts) : null;
}
