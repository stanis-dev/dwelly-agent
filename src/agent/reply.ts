import {
    convertToModelMessages,
    createUIMessageStream,
    stepCountIs,
    streamText,
    toUIMessageStream,
    type LanguageModel,
    type UIMessage,
    type UIMessageStreamWriter,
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
//
// The message guard and the agent start together, so the guard costs no extra wait. Until the guard clears
// the message, the agent's text is held back and its tool calls wait. A flagged message stops the agent,
// and the tenant gets a fixed reply instead.
export async function reply(
    db: Db,
    { chatId, messages, model = defaultModel, guardModel = defaultModel, abortSignal }: ReplyInput,
) {
    const modelId = typeof model === "string" ? model : model.modelId;
    const trace = startRun(db, { chatId, model: modelId, system: systemPrompt });
    const metadata: ReplyMetadata = { runId: trace.runId };

    // Stops the agent when the browser goes away or the guard flags the message.
    const stopAgent = new AbortController();
    const agentSignal = abortSignal ? AbortSignal.any([abortSignal, stopAgent.signal]) : stopAgent.signal;

    const text = newestUserText(messages);
    const screenStartedAt = Date.now();
    const screening = screenMessage(text, guardModel, abortSignal).then(screened => {
        trace.messageScreened(text, screened.verdict, screenStartedAt, screened.usage);
        return screened.verdict;
    });
    // True once the guard has passed the message. Tools wait on it; a guard failure counts as flagged.
    const cleared = screening.then(verdict => !verdict.flagged).catch(() => false);

    const result = streamText({
        model,
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        tools,
        abortSignal: agentSignal,
        // Runs before every tool call, once the message guard has cleared the message. A denied call never executes.
        toolApproval: {
            lookupTenant: async (input, { messages }) =>
                (await cleared)
                    ? trace.guarded("oneTenantPerChat", input, oneTenantPerChat(input.email, messages))
                    : { type: "denied", reason: "The message guard flagged this message." },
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

    const stream = createUIMessageStream({
        execute: async ({ writer }) => {
            const verdict = await screening.catch(error => {
                // The guard failed, so nothing reaches the tenant: stop the agent and end the run as an error.
                trace.failed(error);
                stopAgent.abort();
                throw error;
            });
            if (verdict.flagged) {
                trace.flagged();
                stopAgent.abort();
                writeFixedReply(writer, flaggedReply, { ...metadata, flagged: verdict.category });
                return;
            }
            writer.merge(
                toUIMessageStream({
                    stream: result.stream,
                    messageMetadata: ({ part }) => (part.type === "start" ? metadata : undefined),
                }),
            );
        },
    });
    return { runId: trace.runId, stream };
}

function newestUserText(messages: UIMessage[]) {
    const message = messages.findLast(message => message.role === "user");
    return message?.parts.map(part => (part.type === "text" ? part.text : "")).join("\n") ?? "";
}

// A reply written by code, streamed the same way as a model's answer.
function writeFixedReply(writer: UIMessageStreamWriter, text: string, metadata: ReplyMetadata) {
    writer.write({ type: "start", messageMetadata: metadata });
    writer.write({ type: "text-start", id: "fixed" });
    writer.write({ type: "text-delta", id: "fixed", delta: text });
    writer.write({ type: "text-end", id: "fixed" });
    writer.write({ type: "finish" });
}
