import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";

const usage = (input: number, output: number) => ({
    inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: output, text: output, reasoning: 0 },
});

// What the fake model says on one call: call a tool, or answer with text.
export type Answer = { tool: string; input: object } | { text: string };

// A fake model that plays one scripted answer per call and keeps the prompts it was sent.
// delayMs makes each answer start late, like a slow model.
export function scriptedModel(answers: Answer[], delayMs = 0) {
    const prompts: LanguageModelV4CallOptions["prompt"][] = [];
    const model = new MockLanguageModelV4({
        doStream: async options => {
            const answer = answers[prompts.length];
            prompts.push(options.prompt);
            if (delayMs) await new Promise(resolve => setTimeout(resolve, delayMs));
            const parts: LanguageModelV4StreamPart[] =
                "tool" in answer
                    ? [
                          { type: "tool-call", toolCallId: `call-${prompts.length}`, toolName: answer.tool, input: JSON.stringify(answer.input) },
                          { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage: usage(100, 10) },
                      ]
                    : [
                          { type: "text-start", id: "t" },
                          { type: "text-delta", id: "t", delta: answer.text },
                          { type: "text-end", id: "t" },
                          { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage: usage(150, 12) },
                      ];
            return { stream: convertArrayToReadableStream(parts) };
        },
    });
    return { model, prompts };
}

// A fake message guard that returns this verdict.
export const guardSays = (flagged: boolean, category = "none", reason = "Scripted verdict.", delayMs = 0) =>
    scriptedModel([{ text: JSON.stringify({ flagged, category, reason }) }], delayMs).model;

// The text a reply's UI message stream carries.
export async function readText(stream: ReadableStream<{ type: string; delta?: string }>) {
    let text = "";
    for await (const chunk of stream) if (chunk.type === "text-delta") text += chunk.delta;
    return text;
}
