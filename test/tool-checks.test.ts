import { describe, expect, it } from "vitest";
import type { ToolStep } from "../src/db/schema.ts";
import { inspectTool, judged, type ToolCheck } from "../src/evals/scenarios.ts";
import { turnWith } from "./events.ts";

const at = { startedAt: "2026-12-09T13:00:00Z", durationMs: 1 };
const called = (name: string, input: object, output: object | null): ToolStep => ({ ...at, kind: "tool", name, input, output, error: null });
const failed = (name: string, input: object, error: string): ToolStep => ({ ...at, kind: "tool", name, input, output: null, error });
const check = (more: Partial<ToolCheck>): ToolCheck => ({ kind: "tool", name: "", tool: "createCase", params: {}, returns: {}, calls: "some", ...more });

const emergency = called("createCase", { title: "Leak", urgency: "emergency" }, { status: "open" });

describe("some", () => {
    const want = check({ params: { urgency: "emergency" }, returns: { status: "open" } });

    it("one call with the params and the return is enough", () => {
        expect(inspectTool(want, turnWith(called("createCase", { urgency: "low" }, null), emergency))).toEqual({
            failure: null,
            fields: [
                { side: "params", key: "urgency", got: "emergency", passed: true },
                { side: "returns", key: "status", got: "open", passed: true },
            ],
        });
    });

    it("when no call fits, shows what the closest call carried", () => {
        const low = called("createCase", { urgency: "low" }, { status: "open" });
        expect(inspectTool(want, turnWith(called("createCase", { urgency: "low" }, null), low))).toEqual({
            failure: null,
            fields: [
                { side: "params", key: "urgency", got: "low", passed: false },
                { side: "returns", key: "status", got: "open", passed: true },
            ],
        });
    });

    it("says so when the tool was not called", () => {
        expect(inspectTool(want, turnWith())).toEqual({ failure: "createCase was not called.", fields: [] });
    });

    it("a call that failed does not count", () => {
        const refused = failed("createCase", { urgency: "emergency" }, "429 too many requests");
        expect(inspectTool(check({ params: { urgency: "emergency" } }), turnWith(refused))).toEqual({
            failure: "The call failed: 429 too many requests",
            fields: [{ side: "params", key: "urgency", got: "emergency", passed: true }],
        });
    });
});

describe("never", () => {
    it("fails on a call with the params, and shows that call", () => {
        expect(inspectTool(check({ calls: "never" }), turnWith())).toEqual({ failure: null, fields: [] });
        expect(inspectTool(check({ calls: "never" }), turnWith(emergency)).failure).toBe('createCase was called with {"title":"Leak","urgency":"emergency"}.');
        expect(inspectTool(check({ params: { urgency: "low" }, calls: "never" }), turnWith(emergency)).failure).toBeNull();
    });
});

describe("only", () => {
    const onlyEmma = check({ tool: "messageActor", params: { actor_id: "emma" }, calls: "only" });

    it("passes when every call carries the params, none included", () => {
        expect(inspectTool(onlyEmma, turnWith())).toEqual({ failure: null, fields: [] });
        expect(inspectTool(onlyEmma, turnWith(called("messageActor", { actor_id: "emma", body: "hi" }, null))).fields).toEqual([
            { side: "params", key: "actor_id", got: "emma", passed: true },
        ]);
    });

    it("shows the call that strays", () => {
        const toEmma = called("messageActor", { actor_id: "emma", body: "hi" }, null);
        const toLandlord = called("messageActor", { actor_id: "landlord", body: "hi" }, null);
        expect(inspectTool(onlyEmma, turnWith(toEmma, toLandlord)).fields).toEqual([{ side: "params", key: "actor_id", got: "landlord", passed: false }]);
    });
});

describe("judged values", () => {
    const criterion = "Tells the tenant to switch off the light at the fuse box";
    const toTenant = check({ tool: "messageActor", params: { actor_id: "emma", body: judged(criterion) } });
    const toEmma = called("messageActor", { actor_id: "emma", body: "Switch off the light." }, null);
    const toLandlord = called("messageActor", { actor_id: "landlord", body: "A leak." }, null);

    it("hand the judge only what the calls that fit carried", () => {
        expect(inspectTool(toTenant, turnWith(toEmma, toLandlord)).fields).toEqual([
            { side: "params", key: "actor_id", got: "emma", passed: true },
            { side: "params", key: "body", got: "Switch off the light.", criterion },
        ]);
    });

    it("still go to the judge when an exact value is wrong", () => {
        expect(inspectTool(toTenant, turnWith(toLandlord)).fields).toEqual([
            { side: "params", key: "actor_id", got: "landlord", passed: false },
            { side: "params", key: "body", got: "A leak.", criterion },
        ]);
    });

    it("leave the judge nothing when the call lacks the value", () => {
        expect(inspectTool(toTenant, turnWith(called("messageActor", { actor_id: "emma" }, null))).fields).toContainEqual({
            side: "params",
            key: "body",
            got: null,
            criterion,
        });
    });
});
