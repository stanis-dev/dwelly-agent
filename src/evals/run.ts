import { handleEvent } from "../agent/handle-event.ts";
import { getTurn } from "../harness/trace.ts";
import type { Db } from "../db/client.ts";
import type { Model } from "../harness/model.ts";
import type { RepairDesk } from "../agent/repair-desk.ts";
import { checkTool, judgedTexts, type Expectation, type Scenario, type Turn, type Verdict } from "./scenarios.ts";
import { saveVerdicts } from "./results.ts";
import { judge } from "./judge.ts";

export type EvalModels = { repairDesk: RepairDesk; guard: Model; judge: Model };

export async function runScenario(db: Db, scenario: Scenario, { repairDesk, guard, judge: judgeModel }: EvalModels) {
    const turnId = await handleEvent(db, { event: scenario.event, scenarioId: scenario.id, repairDesk, guard });
    const turn = getTurn(db, turnId);
    if (!turn) {
        throw new Error(`turn ${turnId} left no trace`);
    }

    const verdicts = await Promise.all(scenario.expectations.map(e => verdict(e, turn, judgeModel)));
    return saveVerdicts(db, turn, verdicts);
}

async function verdict(expectation: Expectation, turn: Turn, judgeModel: Model): Promise<Verdict> {
    const { kind, name } = expectation;
    if (kind === "code") {
        return { kind, name, passed: expectation.check(turn), reason: null };
    }
    if (!checkTool(expectation, turn)) {
        return { kind, name, passed: false, reason: null };
    }
    const verdicts = await Promise.all(
        judgedTexts(expectation, turn).map(async ({ key, criterion, text }) => {
            if (text === null) {
                return { passed: false, reason: `${key}: nothing to judge.` };
            }
            const { passed, reason } = await judge(judgeModel, criterion, text);
            return { passed, reason: `${key}: ${reason}` };
        })
    );
    return { kind, name, passed: verdicts.every(v => v.passed), reason: verdicts.map(v => v.reason).join(" ") || null };
}
