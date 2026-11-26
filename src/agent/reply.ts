import {
    convertToModelMessages,
    createUIMessageStream,
    stepCountIs,
    streamText,
    toUIMessageStream,
    type LanguageModel,
    type UIMessage,
} from "ai";
import type { Db } from "../db/client.ts";
import { flaggedReply, screenMessage } from "./message-guard.ts";
import { model as defaultModel } from "./model.ts";
import { systemPrompt } from "./system-prompt.ts";
import { oneTenantPerChat } from "./tool-guards.ts";
import { tools } from "./tools.ts";
import { startRun } from "./trace.ts";

type ReplyInput = {
    chatId: string;
    messages: UIMessage[];
    model?: LanguageModel;
    guardModel?: LanguageModel;
    abortSignal?: AbortSignal;
};

// What the chat receives with each reply: the run that produced it, and why it was flagged, if it was.
export type ReplyMetadata = { runId: string; flagged?: string };

// Answers the newest user message as a UI message stream for useChat().
export async function reply(
    db: Db,
    { chatId, messages, model = defaultModel, guardModel = defaultModel, abortSignal }: ReplyInput,
) {
    const modelId = typeof model === "string" ? model : model.modelId;
    const trace = startRun(db, { chatId, model: modelId, system: systemPrompt });
    const metadata: ReplyMetadata = { runId: trace.runId };

    // 1. Screen the newest user message. A flagged message gets a fixed answer and never reaches the agent.
    const text = newestUserText(messages);
    const screenStartedAt = Date.now();
    const screened = await screenMessage(text, guardModel, abortSignal).catch(error => {
        if (abortSignal?.aborted) trace.aborted();
        else trace.failed(error);
        throw error;
    });
    trace.messageScreened(text, screened.verdict, screenStartedAt, screened.usage);
    if (screened.verdict.flagged) {
        trace.flagged();
        return { runId: trace.runId, stream: fixedReply(flaggedReply, { ...metadata, flagged: screened.verdict.category }) };
    }

    // 2. Let the agent answer.
    const result = streamText({
        model,
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        tools,
        abortSignal,
        // Guards run before each tool call; a denied call never executes.
        toolApproval: {
            lookupTenant: (input, { messages }) =>
                trace.guarded("oneTenantPerChat", input, oneTenantPerChat(input.email, messages)),
        },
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

    const stream = toUIMessageStream({
        stream: result.stream,
        messageMetadata: ({ part }) => (part.type === "start" ? metadata : undefined),
    });
    return { runId: trace.runId, stream };
}

function newestUserText(messages: UIMessage[]) {
    const message = messages.findLast(message => message.role === "user");
    return message?.parts.map(part => (part.type === "text" ? part.text : "")).join("\n") ?? "";
}

// A reply written by code, streamed the same way as a model's answer.
function fixedReply(text: string, metadata: ReplyMetadata) {
    return createUIMessageStream({
        execute: ({ writer }) => {
            writer.write({ type: "start", messageMetadata: metadata });
            writer.write({ type: "text-start", id: "fixed" });
            writer.write({ type: "text-delta", id: "fixed", delta: text });
            writer.write({ type: "text-end", id: "fixed" });
            writer.write({ type: "finish" });
        },
    });
}
