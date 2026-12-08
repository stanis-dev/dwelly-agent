import type { LanguageModelV4CallOptions, LanguageModelV4GenerateResult } from "@ai-sdk/provider";
import { MockLanguageModelV4 } from "ai/test";
import type { MessageVerdict } from "../src/agent/message-guard.ts";
import type { Model } from "../src/harness/model.ts";

const usage = (input: number, { text, reasoning }: { text: number; reasoning: number }) => ({
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: text + reasoning, text, reasoning },
});

type Call = { tool: string; input: object };
export type Answer = Call | { calls: Call[] } | { text: string } | (Call & { reasoning: string; reasoningTokens: number });

export function scriptedModel(answers: Answer[], delayMs: number) {
    const prompts: LanguageModelV4CallOptions["prompt"][] = [];
    const languageModel = new MockLanguageModelV4({
        modelId: "gpt-6-luna",
        doGenerate: async options => {
            const answer = answers[prompts.length];
            prompts.push(options.prompt);
            await new Promise(resolve => setTimeout(resolve, delayMs));
            const result: LanguageModelV4GenerateResult =
                "text" in answer
                    ? {
                          content: [{ type: "text", text: answer.text }],
                          finishReason: { unified: "stop", raw: undefined },
                          usage: usage(150, { text: 12, reasoning: 0 }),
                          warnings: [],
                      }
                    : {
                          content: [
                              ...("reasoning" in answer ? [{ type: "reasoning" as const, text: answer.reasoning }] : []),
                              ...("calls" in answer ? answer.calls : [answer]).map((call, i) => ({
                                  type: "tool-call" as const,
                                  toolCallId: `call-${prompts.length}-${i}`,
                                  toolName: call.tool,
                                  input: JSON.stringify(call.input),
                              })),
                          ],
                          finishReason: { unified: "tool-calls", raw: undefined },
                          usage: usage(100, { text: 10, reasoning: "reasoning" in answer ? answer.reasoningTokens : 0 }),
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
