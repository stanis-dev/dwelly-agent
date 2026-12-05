import type { LanguageModelUsage } from "ai";
import { expect, test } from "vitest";
import { cost } from "../src/harness/cost.ts";

const usage = (inputTokens: number, cacheReadTokens: number, outputTokens: number) =>
    ({ inputTokens, outputTokens, inputTokenDetails: { cacheReadTokens } }) as LanguageModelUsage;

test("cached input is billed at the cached rate, the rest at the input rate", () => {
    expect(cost("gpt-6.1-terra", usage(1000, 200, 100))).toBeCloseTo(0.00131, 10);
});

test("a model with no price has no cost", () => {
    expect(cost("mock-model-id", usage(1000, 0, 100))).toBeUndefined();
});
