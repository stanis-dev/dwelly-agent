import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { model } from "./model.ts";
import { systemPrompt } from "./system-prompt.ts";
import { tools } from "./tools.ts";

export async function reply(messages: UIMessage[]) {
    return streamText({
        model,
        system: systemPrompt,
        messages: await convertToModelMessages(messages),
        tools,
        // Each tool call with its result takes one step, and the final answer another.
        stopWhen: stepCountIs(5),
    });
}
