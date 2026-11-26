import { convertToModelMessages, stepCountIs, streamText, type LanguageModel, type UIMessage } from "ai";
import type { Db } from "../db/client.ts";
import { model as defaultModel } from "./model.ts";
import { systemPrompt } from "./system-prompt.ts";
import { tools } from "./tools.ts";
import { startRun } from "./trace.ts";

type ReplyInput = { chatId: string; messages: UIMessage[]; model?: LanguageModel; abortSignal?: AbortSignal };

export async function reply(db: Db, { chatId, messages, model = defaultModel, abortSignal }: ReplyInput) {
    const modelId = typeof model === "string" ? model : model.modelId;
    const trace = startRun(db, { chatId, model: modelId, system: systemPrompt });

    const result = streamText({
        model,
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        tools,
        abortSignal,
        // Each tool call with its result takes one step, and the final answer another.
        stopWhen: stepCountIs(5),
        onStepStart: event => trace.modelStarted(event.messages),
        onStepEnd: step => trace.modelEnded(step),
        onToolExecutionStart: event => trace.toolStarted(event),
        onToolExecutionEnd: event => trace.toolEnded(event),
        onEnd: event => trace.ended(event.finishReason, event.totalUsage),
        onAbort: () => trace.aborted(),
        onError: ({ error }) => trace.failed(error),
    });

    return { runId: trace.runId, result };
}
