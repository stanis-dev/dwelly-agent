import { stepCountIs, streamText } from "ai";
import { model } from "./model.ts";

// The ChatGPT backend only answers streamed requests, so use streamText, not generateText.
const result = streamText({ model, prompt: "Say hi.", stopWhen: stepCountIs(1) });
console.log(await result.text);
