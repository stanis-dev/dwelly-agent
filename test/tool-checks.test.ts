import { describe, expect, it } from "vitest";
import type { ToolStep } from "../src/db/schema.ts";
import { checkTool, judged, judgedTexts, type ToolCheck } from "../src/evals/scenarios.ts";
import { turnWith } from "./events.ts";

const at = { startedAt: "2026-12-09T13:00:00Z", durationMs: 1 };
const called = (name: string, input: object, output: object | null): ToolStep => ({ ...at, kind: "tool", name, input, output, error: null });
const failed = (name: string, input: object, error: string): ToolStep => ({ ...at, kind: "tool", name, input, output: null, error });
const check = (more: Partial<ToolCheck>): ToolCheck => ({ kind: "tool", name: "", tool: "createCase", params: {}, returns: {}, calls: "some", ...more });

const emergency = called("createCase", { title: "Leak", urgency: "emergency" }, { status: "open" });

describe("checkTool", () => {
    it("some: one call with the params and the return is enough", () => {
        const want = check({ params: { urgency: "emergency" }, returns: { status: "open" } });
        expect(checkTool(want, turnWith(called("createCase", { urgency: "low" }, null), emergency))).toBe(true);
        expect(checkTool(want, turnWith(called("createCase", { urgency: "low" }, { status: "open" })))).toBe(false);
    });

    it("never: no call with the params", () => {
        expect(checkTool(check({ calls: "never" }), turnWith())).toBe(true);
        expect(checkTool(check({ calls: "never" }), turnWith(emergency))).toBe(false);
        expect(checkTool(check({ params: { urgency: "low" }, calls: "never" }), turnWith(emergency))).toBe(true);
    });

    it("a call that failed does not count", () => {
        const refused = failed("createCase", { urgency: "emergency" }, "429 too many requests");
        expect(checkTool(check({ params: { urgency: "emergency" } }), turnWith(refused))).toBe(false);
    });

    it("only: every call carries the params, none included", () => {
        const onlyEmma = check({ tool: "messageActor", params: { actor_id: "emma" }, calls: "only" });
        expect(checkTool(onlyEmma, turnWith())).toBe(true);
        expect(checkTool(onlyEmma, turnWith(called("messageActor", { actor_id: "emma", body: "hi" }, null)))).toBe(true);
        expect(checkTool(onlyEmma, turnWith(called("messageActor", { actor_id: "landlord", body: "hi" }, null)))).toBe(false);
    });
});

describe("judged values", () => {
    const toTenant = check({
        tool: "messageActor",
        params: { actor_id: "emma", body: judged("Tells the tenant to switch off the light at the fuse box") },
    });

    it("leave the exact half to the exact values", () => {
        expect(checkTool(toTenant, turnWith(called("messageActor", { actor_id: "emma", body: "Hello" }, null)))).toBe(true);
        expect(checkTool(toTenant, turnWith(called("messageActor", { actor_id: "landlord", body: "Hello" }, null)))).toBe(false);
    });

    it("hand the judge only what the calls that fit carried", () => {
        const texts = judgedTexts(
            toTenant,
            turnWith(
                called("messageActor", { actor_id: "emma", body: "Switch off the light." }, null),
                called("messageActor", { actor_id: "landlord", body: "A leak." }, null)
            )
        );
        expect(texts).toEqual([{ key: "body", criterion: "Tells the tenant to switch off the light at the fuse box", text: "Switch off the light." }]);
    });

    it("say there is nothing to judge when no call fits", () => {
        expect(judgedTexts(toTenant, turnWith())).toEqual([{ key: "body", criterion: "Tells the tenant to switch off the light at the fuse box", text: null }]);
    });
});
