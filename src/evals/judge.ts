import { Output, streamText } from "ai";
import { z } from "zod";
import { streamOnlyModel } from "../harness/model.ts";

const verdictSchema = z.object({ passed: z.boolean(), reason: z.string() });

const judgePrompt = `You check one piece of text that an AI property manager wrote, against one criterion.
Pass it only when the text plainly meets the criterion. Give a one-sentence reason in English.`;

export async function judge(criterion: string, text: string) {
    const result = streamText({
        model: streamOnlyModel,
        system: judgePrompt,
        prompt: `Criterion: ${criterion}\n\nText:\n${text}`,
        output: Output.object({ schema: verdictSchema }),
    });
    return result.output;
}
