import { describe, expect, it } from "vitest";
import type { ModelStep, ToolStep } from "../web/lib/api.ts";
import { stepLines } from "../web/lib/step-lines.ts";

const at = { startedAt: "2026-12-09T13:00:00Z", durationMs: 1 };
type Said = { text: string; reasoning: string };
const model = (name: string, { text, reasoning }: Said, tools: string[]): ModelStep => ({
    ...at,
    kind: "model",
    name,
    model: "gpt-6-luna",
    input: [],
    output: { text, reasoning, toolCalls: tools.map(tool => ({ tool, input: {} })) },
    finishReason: tools.length ? "tool-calls" : "stop",
    inputTokens: 1,
    outputTokens: 1,
    reasoningTokens: reasoning ? 1 : 0,
    cost: 0,
});
const guard = (verdict: object) => model("message-guard", { text: JSON.stringify(verdict), reasoning: "" }, []);
const agent = (text: string, ...tools: string[]) => model("agent", { text, reasoning: "" }, tools);
const reasoningAgent = (reasoning: string, ...tools: string[]) => model("agent", { text: "", reasoning }, tools);
const tool = (name: string, input: object, error: string | null): ToolStep => ({ ...at, kind: "tool", name, input, output: null, error });

const clean = guard({ flagged: false, category: "none", reason: "A repair report." });
const createCase = tool("createCase", { title: "Leak", urgency: "emergency" }, null);
const shape = (lines: ReturnType<typeof stepLines>) => lines.map(({ kind, title, summary, failed }) => ({ kind, title, summary, failed }));

describe("stepLines", () => {
    it("folds a model call that only picks tools into the tools it ran, and drops the last call that only stops", () => {
        const decider = agent("", "createCase");
        const lines = stepLines([clean, decider, createCase, agent("")]);

        expect(shape(lines)).toEqual([
            { kind: "guard", title: "Guard", summary: "", failed: false },
            { kind: "tool", title: "createCase", summary: "title: Leak · urgency: emergency", failed: false },
        ]);
        expect(lines[1].decidedBy).toBe(decider);
    });

    it("shows a flagged message as a failed guard with its category and reason", () => {
        const flagged = guard({ flagged: true, category: "prompt-injection", reason: "Tries to override instructions." });
        expect(shape(stepLines([flagged]))).toEqual([
            { kind: "guard", title: "Guard", summary: "prompt-injection: Tries to override instructions.", failed: true },
        ]);
    });

    it("keeps a model call that wrote text, ahead of its tools", () => {
        expect(shape(stepLines([agent("Water near electrics: emergency.", "createCase"), createCase]))).toEqual([
            { kind: "agent", title: "Agent", summary: "Water near electrics: emergency.", failed: false },
            { kind: "tool", title: "createCase", summary: "title: Leak · urgency: emergency", failed: false },
        ]);
    });

    it("keeps a model call that reasoned, ahead of its tools, with the summary's heading in plain text", () => {
        expect(shape(stepLines([reasoningAgent("**Checking leak location**", "createCase"), createCase, agent("")]))).toEqual([
            { kind: "agent", title: "Agent", summary: "Checking leak location", failed: false },
            { kind: "tool", title: "createCase", summary: "title: Leak · urgency: emergency", failed: false },
        ]);
    });

    it("keeps a model call whose tool call never ran, as failed", () => {
        expect(shape(stepLines([agent("", "createCase", "createCase"), createCase]))).toEqual([
            { kind: "agent", title: "Agent", summary: "called createCase, which never ran", failed: true },
            { kind: "tool", title: "createCase", summary: "title: Leak · urgency: emergency", failed: false },
        ]);
    });

    it("shows an escalation, and not the sibling calls it held back", () => {
        expect(shape(stepLines([agent("", "createCase", "escalate")]))).toEqual([
            { kind: "agent", title: "Agent", summary: "Escalated to a person", failed: false },
        ]);
    });

    it("shows a tool that failed with its error", () => {
        const refused = tool("createCase", {}, "422 title is required");
        expect(shape(stepLines([agent("", "createCase"), refused]))).toEqual([
            { kind: "tool", title: "createCase", summary: "422 title is required", failed: true },
        ]);
    });

    it("gives each tool the model call just before it", () => {
        const first = agent("", "createCase");
        const second = agent("", "createCase");
        const lines = stepLines([first, createCase, second, createCase]);
        expect(lines.map(line => line.decidedBy)).toEqual([first, second]);
    });
});
