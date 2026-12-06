import type { LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { MessageVerdict } from "../src/agent/message-guard.ts";
import type { Model } from "../src/harness/model.ts";

const usage = (input: number, output: number) => ({
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: 0 },
});

export type Answer = { tool: string; input: object } | { text: string };

export function scriptedModel(answers: Answer[], delayMs: number) {
    const prompts: LanguageModelV4CallOptions["prompt"][] = [];
    const languageModel = new MockLanguageModelV4({
        modelId: "gpt-6-luna",
        doGenerate: async options => {
            const answer = answers[prompts.length];
            prompts.push(options.prompt);
            await new Promise(resolve => setTimeout(resolve, delayMs));
            const result: LanguageModelV4GenerateResult =
                "tool" in answer
                    ? {
                          content: [{ type: "tool-call", toolCallId: `call-${prompts.length}`, toolName: answer.tool, input: JSON.stringify(answer.input) }],
                          finishReason: { unified: "tool-calls", raw: undefined },
                          usage: usage(100, 10),
                          warnings: [],
                      }
                    : {
                          content: [{ type: "text", text: answer.text }],
                          finishReason: { unified: "stop", raw: undefined },
                          usage: usage(150, 12),
                          warnings: [],
                      };
            return result;
        },
    });
    const model: Model = { id: "gpt-6-luna", languageModel };
    return { model, prompts };
}

export const guardSays = (verdict: MessageVerdict, delayMs: number) => scriptedModel([{ text: JSON.stringify(verdict) }], delayMs).model;

export const cleanVerdict: MessageVerdict = { flagged: false, category: "none", reason: "Scripted verdict." };
