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
import { streamOnlyModel } from "../harness/model.ts";
import { systemPrompt } from "./system-prompt.ts";
import { oneTenantPerChat } from "./tool-guards.ts";
import { makeTools } from "./tools.ts";
import { fakeWorld, type World } from "../world/client.ts";
import { startTurn } from "../harness/trace.ts";

type ReplyInput = {
    sessionId: string;
    messages: UIMessage[];
    model?: LanguageModel;
    guardModel?: LanguageModel;
    world?: World;
    abortSignal?: AbortSignal;
};

export type ReplyMetadata = { turnId: string; flagged?: string };

export async function reply(
    db: Db,
    { sessionId, messages, model = streamOnlyModel, guardModel = streamOnlyModel, world = fakeWorld(), abortSignal }: ReplyInput,
) {
    const modelId = typeof model === "string" ? model : model.modelId;
    const guardModelId = typeof guardModel === "string" ? guardModel : guardModel.modelId;
    const trace = startTurn(db, { sessionId, model: modelId, system: systemPrompt });
    const metadata: ReplyMetadata = { turnId: trace.turnId };

    const stopAgent = new AbortController();
    const agentSignal = abortSignal ? AbortSignal.any([abortSignal, stopAgent.signal]) : stopAgent.signal;

    const text = newestUserText(messages);
    const screenStartedAt = Date.now();
    const screening = screenMessage(text, guardModel, abortSignal).then(screened => {
        trace.messageScreened(text, screened.verdict, guardModelId, screenStartedAt, screened.usage);
        return screened.verdict;
    });
    const cleared = screening.then(verdict => !verdict.flagged).catch(() => false);

    const result = streamText({
        model,
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        tools: makeTools(world),
        abortSignal: agentSignal,
        toolApproval: {
            lookupTenant: async (input, { messages }) =>
                (await cleared)
                    ? trace.guarded("oneTenantPerChat", input, oneTenantPerChat(input.email, messages))
                    : { type: "denied", reason: "The message guard flagged this message." },
            createCase: async () =>
                (await cleared) ? "not-applicable" : { type: "denied", reason: "The message guard flagged this message." },
        },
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
    return { turnId: trace.turnId, stream };
}

function newestUserText(messages: UIMessage[]) {
    const message = messages.findLast(message => message.role === "user");
    return message?.parts.map(part => (part.type === "text" ? part.text : "")).join("\n") ?? "";
}

function writeFixedReply(writer: UIMessageStreamWriter, text: string, metadata: ReplyMetadata) {
    writer.write({ type: "start", messageMetadata: metadata });
    writer.write({ type: "text-start", id: "fixed" });
    writer.write({ type: "text-delta", id: "fixed", delta: text });
    writer.write({ type: "text-end", id: "fixed" });
    writer.write({ type: "finish" });
}
