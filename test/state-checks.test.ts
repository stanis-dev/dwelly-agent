import { describe, expect, it } from "vitest";
import { readState, writeState, type CaseMessage, type CaseState, type CaseWorkOrder } from "../src/db/state.ts";
import { openDb } from "../src/db/client.ts";
import { inspectState, judged, type StateCheck } from "../src/evals/scenarios.ts";

const at = new Date("2026-12-09T13:00:00Z");
const said = (from: string, body: string): CaseMessage => ({ from, actorId: "act_tenant_1", name: null, body, sentAt: at });
const stored = (id: string, more: Partial<CaseState>): CaseState => ({
    id,
    turnId: "turn-1",
    reporterId: "act_tenant_1",
    title: "Leak under the sink",
    description: "A slow drip. Medium because the tenant can live with it.",
    classification: { urgency: "medium", rationale: "A slow drip that a tub catches." },
    messages: [],
    workOrders: [],
    propertyId: null,
    status: "open",
    createdAt: at,
    updatedAt: at,
    ...more,
});
const order = (costEstimateGbp: number | null): CaseWorkOrder => ({
    id: `order-${costEstimateGbp}`,
    contractorId: "c_A",
    slot: null,
    status: "accepted",
    costEstimateGbp,
    landlordApproved: false,
    createdAt: at,
});
const urgent = (urgency: "medium" | "high") => ({ classification: { urgency, rationale: null } });
const expecting = (...cases: StateCheck["cases"]): StateCheck => ({ kind: "state", name: "", cases });

describe("inspectState", () => {
    it("passes when the state holds the one case the scenario expects", () => {
        expect(inspectState(expecting({ status: "open", classification: { urgency: "medium" } }), { cases: [stored("a", {})] })).toEqual({
            failure: null,
            fields: [
                { side: "case", row: 0, key: "status", got: "open", passed: true },
                { side: "case", row: 0, key: "classification.urgency", got: "medium", passed: true },
            ],
        });
    });

    it("shows what the stored case holds where it differs", () => {
        const { fields } = inspectState(expecting({ classification: { urgency: "high" } }), { cases: [stored("a", {})] });
        expect(fields).toEqual([{ side: "case", row: 0, key: "classification.urgency", got: "medium", passed: false }]);
    });

    it("fails on a missing case and on an extra one", () => {
        expect(inspectState(expecting({ status: "open" }), { cases: [] })).toEqual({ failure: "The state holds 0 cases; the scenario expects 1.", fields: [] });
        expect(inspectState(expecting({ status: "open" }), { cases: [stored("a", {}), stored("b", {})] }).failure).toBe(
            "The state holds 2 cases; the scenario expects 1."
        );
        expect(inspectState(expecting(), { cases: [stored("a", {})] }).failure).toBe("The state holds 1 case; the scenario expects 0.");
        expect(inspectState(expecting(), { cases: [] })).toEqual({ failure: null, fields: [] });
    });

    it("pairs each expected case with the stored case closest to it", () => {
        const state = { cases: [stored("lock", urgent("high")), stored("leak", urgent("medium"))] };
        const { fields } = inspectState(expecting({ classification: { urgency: "medium" } }, { classification: { urgency: "high" } }), state);
        expect(fields.map(field => "passed" in field && field.passed)).toEqual([true, true]);
    });

    it("hands judged values to the judge", () => {
        const check = expecting({ description: judged("Says the tenant can live with it") });
        expect(inspectState(check, { cases: [stored("a", {})] }).fields).toEqual([
            {
                side: "case",
                row: 0,
                key: "description",
                got: "A slow drip. Medium because the tenant can live with it.",
                criterion: "Says the tenant can live with it",
            },
        ]);
    });

    it("checks the last message filed under the case", () => {
        const check = expecting({ lastMessage: { from: "manager", body: judged("tells the tenant to keep the tub in place") } });
        const messages = [said("tenant", "There is a drip under the sink."), said("manager", "Hannah, please keep the tub in place.")];
        expect(inspectState(check, { cases: [stored("a", { messages })] }).fields).toEqual([
            { side: "case", row: 0, key: "lastMessage.from", got: "manager", passed: true },
            {
                side: "case",
                row: 0,
                key: "lastMessage.body",
                got: "Hannah, please keep the tub in place.",
                criterion: "tells the tenant to keep the tub in place",
            },
        ]);
    });

    it("finds nothing to judge in a case without messages", () => {
        const check = expecting({ lastMessage: { from: "manager", body: judged("says a visit will be arranged") } });
        expect(inspectState(check, { cases: [stored("a", {})] }).fields).toEqual([
            { side: "case", row: 0, key: "lastMessage.from", got: null, passed: false },
            { side: "case", row: 0, key: "lastMessage.body", got: null, criterion: "says a visit will be arranged" },
        ]);
    });

    it("checks the newest work order raised for the case", () => {
        const check = expecting({ workOrder: { costEstimateGbp: 310, landlordApproved: false } });
        expect(inspectState(check, { cases: [stored("a", { workOrders: [order(null), order(310)] })] }).fields).toEqual([
            { side: "case", row: 0, key: "workOrder.costEstimateGbp", got: 310, passed: true },
            { side: "case", row: 0, key: "workOrder.landlordApproved", got: false, passed: true },
        ]);
    });
});

describe("writeState", () => {
    it("stores a case with its messages and work orders, and readState gives the same state back", () => {
        const db = openDb(":memory:");
        const state = { cases: [stored("a", { messages: [said("tenant", "There is a drip under the sink.")], workOrders: [order(310)] })], unfiled: [] };
        writeState(db, state);
        expect(readState(db)).toEqual(state);
    });
});
