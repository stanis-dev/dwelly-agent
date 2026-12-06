import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAIOAuthTransport } from "@openai-oauth/core";
import { openaiCredentials } from "@openai-oauth/local";
import type { LanguageModel } from "ai";
import { z } from "zod";

export const ModelId = z.enum(["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol"]);
export type ModelId = z.infer<typeof ModelId>;

export type Model = { id: ModelId; languageModel: LanguageModel };
export type Models = { agent: Model; guard: Model; judge: Model };

const credentials = openaiCredentials();
const transport = createOpenAIOAuthTransport({ auth: () => credentials.getSession() });
const openai = createOpenAI({
    apiKey: "chatgpt-login",
    baseURL: transport.baseURL,
    fetch: transport.fetch,
});

export const chatgptModel = (id: ModelId): Model => ({ id, languageModel: openai.responses(id) });
