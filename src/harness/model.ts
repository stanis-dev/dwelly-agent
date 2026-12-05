import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAIOAuthTransport } from "@openai-oauth/core";
import { openaiCredentials } from "@openai-oauth/local";

const credentials = openaiCredentials();
const transport = createOpenAIOAuthTransport({ auth: () => credentials.getSession() });
const openai = createOpenAI({
    apiKey: "chatgpt-login",
    baseURL: transport.baseURL,
    fetch: transport.fetch,
});

export const streamOnlyModel = openai.responses(process.env.MODEL ?? "gpt-6-luna");
