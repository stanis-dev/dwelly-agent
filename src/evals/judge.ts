import { generateText, Output } from "ai";
import { z } from "zod";
import type { Model } from "../harness/model.ts";
import { traced } from "../harness/trace.ts";

const verdictSchema = z.object({ passed: z.boolean(), reason: z.string() });

const judgePrompt = `You check one piece of text that an AI property manager wrote against an expectation: what the text should state, ask or tell its reader to do.

Judge the meaning.
- Pass the text when it states the expectation in any words. A synonym counts, and so does a wording that is broader or narrower than the expectation's while it points at the same thing.
- The manager writes from a tenant's report, so "no X is reported" states "there is no X".
- The text may leave unnamed the thing the report is about. Read it as speaking of the thing the expectation names.
- Pass the text when it states the expectation and adds other facts or conclusions.
- When the expectation joins alternatives with "or", one of them is enough.
- Fail the text when it leaves the expectation out, rests on a different fact, or contradicts the expectation.

Give a one-sentence reason in English.`;

export async function judge(model: Model, criterion: string, text: string) {
    const result = await generateText({
        model: model.languageModel,
        instructions: judgePrompt,
        prompt: `Expectation: ${criterion}\n\nText:\n${text}`,
        output: Output.object({ schema: verdictSchema }),
        telemetry: traced("judge"),
    });
    return result.output;
}
