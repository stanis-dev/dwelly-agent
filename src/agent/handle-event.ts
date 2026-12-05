import { stepCountIs, streamText, type LanguageModel } from "ai";
import type { Db } from "../db/client.ts";
import { screenMessage } from "./message-guard.ts";
import { streamOnlyModel } from "../harness/model.ts";
import { systemPrompt } from "./system-prompt.ts";
import { makeTools } from "./tools.ts";
import { fakeWorld, type World } from "../world/client.ts";
import { eventText, type Event } from "../world/schemas.ts";
import { startTurn } from "../harness/trace.ts";

type HandleEventInput = {
    event: Event;
    scenarioId?: string;
    model?: LanguageModel;
    guardModel?: LanguageModel;
    world?: World;
    abortSignal?: AbortSignal;
};

export async function handleEvent(
    db: Db,
    { event, scenarioId, model = streamOnlyModel, guardModel = streamOnlyModel, world = fakeWorld(), abortSignal }: HandleEventInput,
) {
    const modelId = typeof model === "string" ? model : model.modelId;
    const guardModelId = typeof guardModel === "string" ? guardModel : guardModel.modelId;
    const trace = startTurn(db, { event, scenarioId, model: modelId, system: systemPrompt });

    const stopAgent = new AbortController();
    const agentSignal = abortSignal ? AbortSignal.any([abortSignal, stopAgent.signal]) : stopAgent.signal;

    const text = eventText(event);
    const screenStartedAt = Date.now();
    const screening = screenMessage(text, guardModel, abortSignal).then(screened => {
        trace.messageScreened(text, screened.verdict, guardModelId, screenStartedAt, screened.usage);
        return screened.verdict;
    });
    const cleared = screening.then(verdict => !verdict.flagged).catch(() => false);

    const result = streamText({
        model,
        system: systemPrompt,
        prompt: JSON.stringify(event, null, 2),
        tools: makeTools(world),
        abortSignal: agentSignal,
        toolApproval: {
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

    const verdict = await screening.catch(error => {
        trace.failed(error);
        return undefined;
    });
    if (!verdict || verdict.flagged) {
        if (verdict) trace.flagged();
        stopAgent.abort();
    }
    await result.consumeStream();
    return trace.turnId;
}
