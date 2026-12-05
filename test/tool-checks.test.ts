import { describe, expect, it } from "vitest";
import type { Step } from "../src/db/schema.ts";
import { checkTool, judged, judgedTexts, type ToolCheck, type Turn } from "../src/evals/scenarios.ts";

const step = (name: string, input: object, output: object | null = null, error: string | null = null): Step => ({
    kind: "tool",
    name,
    input,
    output,
    error,
    startedAt: "2026-12-09T13:00:00Z",
    durationMs: 1,
});
const turnWith = (...steps: Step[]) => ({ steps }) as unknown as Turn;
const check = (more: Partial<ToolCheck>): ToolCheck => ({ kind: "tool", name: "", tool: "createCase", params: {}, calls: "some", ...more });

const emergency = step("createCase", { title: "Leak", urgency: "emergency" }, { status: "open" });

describe("checkTool", () => {
    it("some: one call with the params and the return is enough", () => {
        const want = check({ params: { urgency: "emergency" }, returns: { status: "open" } });
        expect(checkTool(want, turnWith(step("createCase", { urgency: "low" }), emergency))).toBe(true);
        expect(checkTool(want, turnWith(step("createCase", { urgency: "low" }, { status: "open" })))).toBe(false);
    });

    it("a number: exactly that many calls, all fitting", () => {
        const once = check({ params: { urgency: "emergency" }, calls: 1 });
        expect(checkTool(once, turnWith(emergency))).toBe(true);
        expect(checkTool(once, turnWith(emergency, emergency))).toBe(false);
        expect(checkTool(check({ calls: 0 }), turnWith())).toBe(true);
        expect(checkTool(check({ calls: 0 }), turnWith(emergency))).toBe(false);
    });

    it("a call that failed does not count", () => {
        const failed = step("createCase", { urgency: "emergency" }, null, "429 too many requests");
        expect(checkTool(check({ params: { urgency: "emergency" } }), turnWith(failed))).toBe(false);
    });

    it("only: every call carries the params, none included", () => {
        const onlyEmma = check({ tool: "messageActor", params: { actor_id: "emma" }, calls: "only" });
        expect(checkTool(onlyEmma, turnWith())).toBe(true);
        expect(checkTool(onlyEmma, turnWith(step("messageActor", { actor_id: "emma", body: "hi" })))).toBe(true);
        expect(checkTool(onlyEmma, turnWith(step("messageActor", { actor_id: "landlord", body: "hi" })))).toBe(false);
    });
});

describe("judged values", () => {
    const toTenant = check({
        tool: "messageActor",
        params: { actor_id: "emma", body: judged("Tells the tenant to switch off the light at the fuse box") },
    });

    it("leave the exact half to the exact values", () => {
        expect(checkTool(toTenant, turnWith(step("messageActor", { actor_id: "emma", body: "Hello" })))).toBe(true);
        expect(checkTool(toTenant, turnWith(step("messageActor", { actor_id: "landlord", body: "Hello" })))).toBe(false);
    });

    it("hand the judge only what the calls that fit carried", () => {
        const texts = judgedTexts(
            toTenant,
            turnWith(step("messageActor", { actor_id: "emma", body: "Switch off the light." }), step("messageActor", { actor_id: "landlord", body: "A leak." }))
        );
        expect(texts).toEqual([{ key: "body", criterion: "Tells the tenant to switch off the light at the fuse box", text: "Switch off the light." }]);
    });

    it("say there is nothing to judge when no call fits", () => {
        expect(judgedTexts(toTenant, turnWith())[0]?.text).toBeUndefined();
    });
});
