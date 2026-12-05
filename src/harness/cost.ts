import type { LanguageModelUsage } from "ai";

const dollarsPerMillionTokens: Record<string, { input: number; cached: number; output: number }> = {
    "gpt-6-luna": { input: 0.1, cached: 0.01, output: 0.5 },
    "gpt-6.1-terra": { input: 1, cached: 0.05, output: 5 },
    "gpt-6.2-sol": { input: 2, cached: 0.1, output: 10 },
};

export function cost(model: string, usage: LanguageModelUsage) {
    const price = dollarsPerMillionTokens[model];
    if (!price) return undefined;
    const cached = usage.inputTokenDetails?.cacheReadTokens ?? 0;
    const fresh = (usage.inputTokens ?? 0) - cached;
    return (fresh * price.input + cached * price.cached + (usage.outputTokens ?? 0) * price.output) / 1_000_000;
}
