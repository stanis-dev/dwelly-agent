import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAIOAuthTransport } from "@openai-oauth/core";
import { openaiCredentials } from "@openai-oauth/local";
import type { LanguageModel } from "ai";
import { z } from "zod";
import { sharedFlight } from "./shared-flight.ts";

export const ModelId = z.enum(["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"]);
export type ModelId = z.infer<typeof ModelId>;
export const defaultModelId: ModelId = "gpt-6.1-terra";

export type Model = { id: ModelId; languageModel: LanguageModel };
export type Models = { agent: Model; guard: Model; judge: Model };

const credentials = openaiCredentials();
// getSession refreshes a stale token on every call, and the token endpoint answers a burst of refreshes with HTTP 429.
const session = sharedFlight(() => credentials.getSession());
const transport = createOpenAIOAuthTransport({ auth: session });
const openai = createOpenAI({
    apiKey: "chatgpt-login",
    baseURL: transport.baseURL,
    fetch: transport.fetch,
});

export const chatgptModel = (id: ModelId): Model => ({ id, languageModel: openai.responses(id) });
