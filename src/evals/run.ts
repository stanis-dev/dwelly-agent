import { handleEvent } from "../agent/handle-event.ts";
import { readState, writeState, type State } from "../db/state.ts";
import { openDb, type Db } from "../db/client.ts";
import type { Model, Models } from "../harness/model.ts";
import { stepsCost } from "../harness/cost.ts";
import { lastJudgedTurn, saveVerdicts, type Judged } from "../db/eval-results.ts";
import { getTurn } from "../db/turns.ts";
import { collectSteps } from "../harness/trace.ts";
import { evalWorld, fakeWorldApi } from "./fake-world-api.ts";
import { judge } from "./judge.ts";
import { inspectState, inspectTool, type Expectation, type Field, type FieldVerdict, type Scenario, type Turn, type Verdict } from "./scenarios.ts";

function stateDbWith(startingState: State) {
    const stateDb = openDb(":memory:");
    writeState(stateDb, startingState);
    return stateDb;
}

const evalResult = (turn: Turn, { verdicts, judgeCost }: Judged) => ({
    passed: verdicts.every(v => v.passed),
    verdicts,
    turn,
    cost: stepsCost(turn.steps) + judgeCost,
});

export function lastResult(db: Db, scenarioId: string) {
    const last = lastJudgedTurn(db, scenarioId);
    return last && evalResult(last.turn, last);
}

export async function runScenario(db: Db, scenario: Scenario, models: Models) {
    const stateDb = stateDbWith(scenario.startingState);
    try {
        const agent = { model: models.agent, world: evalWorld(fakeWorldApi), stateDb };
        const turnId = await handleEvent(db, { event: scenario.event, scenarioId: scenario.id, agent, guard: models.guard });
        const turn = getTurn(db, turnId);
        if (!turn) {
            throw new Error(`turn ${turnId} left no trace`);
        }

        const ended = { turn, state: readState(stateDb) };
        const judging = await collectSteps(() => Promise.all(scenario.expectations.map(e => verdict(e, ended, models.judge))));
        const judged = { verdicts: judging.result, judgeCost: stepsCost(judging.steps) };
        saveVerdicts(db, turn.id, judged);
        return evalResult(turn, judged);
    } finally {
        stateDb.$client.close();
    }
}

async function fieldVerdict(field: Field, judgeModel: Model): Promise<FieldVerdict> {
    if ("passed" in field) {
        return { ...field, reason: null };
    }
    const { criterion, ...judged } = field;
    if (judged.got === null) {
        return { ...judged, passed: false, reason: "Nothing to judge." };
    }
    return { ...judged, ...(await judge(judgeModel, criterion, judged.got)) };
}

async function verdict(expectation: Expectation, { turn, state }: { turn: Turn; state: State }, judgeModel: Model): Promise<Verdict> {
    const { kind, name } = expectation;
    if (kind === "code") {
        return { kind, name, passed: expectation.check(turn), reason: null, fields: [] };
    }
    const { failure, fields: found } = kind === "tool" ? inspectTool(expectation, turn) : inspectState(expectation, state);
    const fields = await Promise.all(found.map(field => fieldVerdict(field, judgeModel)));
    return { kind, name, passed: !failure && fields.every(field => field.passed), reason: failure, fields };
}
