import type { LanguageModelUsage } from "ai";
import type { Step } from "../db/schema.ts";
import type { ModelId } from "./model.ts";

const dollarsPerMillionTokens = {
    "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
    "gpt-6.1-terra": { input: 1, cached: 0.05, output: 5 },
    "gpt-6.2-sol": { input: 2, cached: 0.1, output: 10 },
} as const;

export function cost(model: ModelId, usage: LanguageModelUsage) {
    const price = dollarsPerMillionTokens[model];
    const cached = usage.inputTokenDetails.cacheReadTokens ?? 0;
    const fresh = (usage.inputTokens ?? 0) - cached;
    const output = usage.outputTokens ?? 0;
    return (fresh * price.input + cached * price.cached + output * price.output) / 1_000_000;
}

export const stepsCost = (steps: Step[]) => steps.reduce((sum, step) => sum + (step.kind === "model" ? step.cost : 0), 0);
