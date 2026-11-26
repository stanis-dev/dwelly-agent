import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAIOAuthTransport } from "@openai-oauth/core";
import { openaiCredentials } from "@openai-oauth/local";

// Bills calls to the ChatGPT plan that `codex login` saved in ~/.codex/auth.json.
// Unofficial route: to use an API key instead, replace this file with createOpenAI({ apiKey }).
const credentials = openaiCredentials();
const transport = createOpenAIOAuthTransport({ auth: () => credentials.getSession() });
const openai = createOpenAI({ apiKey: "chatgpt-login", baseURL: transport.baseURL, fetch: transport.fetch });

export const model = openai.responses(process.env.MODEL ?? "gpt-6-luna");
