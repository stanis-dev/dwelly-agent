import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { evalResults, turns } from "../db/schema.ts";
import { stepsCost } from "../harness/cost.ts";
import { getTurn } from "../harness/trace.ts";
import type { Turn, Verdict } from "./scenarios.ts";

type Judged = { verdicts: Verdict[]; judgeCost: number };

const evalResult = (turn: Turn, { verdicts, judgeCost }: Judged) => ({
    passed: verdicts.every(v => v.passed),
    verdicts,
    turn,
    cost: stepsCost(turn.steps) + judgeCost,
});

export function saveVerdicts(db: Db, turn: Turn, judged: Judged) {
    db.insert(evalResults)
        .values({ turnId: turn.id, ...judged })
        .run();
    return evalResult(turn, judged);
}

export function lastResult(db: Db, scenarioId: string) {
    const row = db
        .select({ turnId: evalResults.turnId, verdicts: evalResults.verdicts, judgeCost: evalResults.judgeCost })
        .from(evalResults)
        .innerJoin(turns, eq(turns.id, evalResults.turnId))
        .where(eq(turns.scenarioId, scenarioId))
        .orderBy(desc(turns.startedAt))
        .limit(1)
        .get();
    const turn = row && getTurn(db, row.turnId);
    return row && turn ? evalResult(turn, row) : null;
}
