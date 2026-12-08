import { guardName, guardVerdict, type ModelStep, type Step, type ToolStep } from "./api.ts";

export type StepLine = {
    kind: "guard" | "agent" | "tool";
    title: string;
    summary: string;
    failed: boolean;
    step: Step;
    decidedBy: ModelStep | null;
};

const shortValue = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

const params = (input: unknown) =>
    typeof input === "object" && input !== null
        ? Object.entries(input)
              .map(([key, value]) => `${key}: ${shortValue(value)}`)
              .join(" · ")
        : shortValue(input);

function guardLine(step: ModelStep): StepLine {
    const verdict = guardVerdict(step);
    if (!verdict) {
        return { kind: "guard", title: "Guard", summary: step.output.text, failed: false, step, decidedBy: null };
    }
    const summary = verdict.flagged ? `${verdict.category}: ${verdict.reason}` : "";
    return { kind: "guard", title: "Guard", summary, failed: verdict.flagged, step, decidedBy: null };
}

function toolLine(step: ToolStep, decidedBy: ModelStep | null): StepLine {
    return { kind: "tool", title: step.name, summary: step.error ?? params(step.input), failed: step.error !== null, step, decidedBy };
}

function callsThatNeverRan(step: ModelStep, ran: ToolStep[]) {
    const left = ran.map(tool => tool.name);
    return step.output.toolCalls.filter(call => {
        const i = left.indexOf(call.tool);
        if (i === -1) {
            return true;
        }
        left.splice(i, 1);
        return false;
    });
}

const said = (step: ModelStep) => step.output.text || step.output.reasoning.replaceAll("**", "");

function agentLines(step: ModelStep, ran: ToolStep[]): StepLine[] {
    if (ran.length === 0 && step.output.toolCalls.some(call => call.tool === "escalate")) {
        return [{ kind: "agent", title: "Agent", summary: "Escalated to a person", failed: false, step, decidedBy: null }];
    }
    const neverRan = callsThatNeverRan(step, ran);
    const failed = neverRan.length > 0;
    const summary = failed ? `called ${neverRan.map(call => call.tool).join(", ")}, which never ran` : said(step);
    const agent: StepLine[] = summary ? [{ kind: "agent", title: "Agent", summary, failed, step, decidedBy: null }] : [];
    return [...agent, ...ran.map(tool => toolLine(tool, step))];
}

const isAgent = (step: Step): step is ModelStep => step.kind === "model" && step.name !== guardName;

function toolsRunAfter(steps: Step[], i: number) {
    const nextModel = steps.findIndex((later, j) => j > i && later.kind === "model");
    return steps.slice(i + 1, nextModel === -1 ? steps.length : nextModel).filter(later => later.kind === "tool");
}

const hasDecider = (steps: Step[], i: number) => {
    const lastModel = steps.slice(0, i).findLast(earlier => earlier.kind === "model");
    return lastModel !== undefined && isAgent(lastModel);
};

export const stepLines = (steps: Step[]): StepLine[] =>
    steps.flatMap((step, i) => {
        if (step.kind === "tool") {
            return hasDecider(steps, i) ? [] : [toolLine(step, null)];
        }
        return isAgent(step) ? agentLines(step, toolsRunAfter(steps, i)) : [guardLine(step)];
    });

function rawAgentLine(step: ModelStep): StepLine {
    const calls = step.output.toolCalls.map(call => call.tool);
    const summary = said(step) || (calls.length ? `calls ${calls.join(", ")}` : "stops");
    return { kind: "agent", title: "Agent", summary, failed: false, step, decidedBy: null };
}

export function rawStepLine(step: Step): StepLine {
    if (step.kind === "tool") {
        return toolLine(step, null);
    }
    return isAgent(step) ? rawAgentLine(step) : guardLine(step);
}
