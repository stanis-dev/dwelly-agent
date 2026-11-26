import type { JSONValue } from "@ai-sdk/provider";
import type { ModelMessage, UIMessage } from "ai";
import { describe, expect, test } from "vitest";
import { oneTenantPerChat } from "../src/agent/tool-guards.ts";
import { reply } from "../src/agent/reply.ts";
import { getRun } from "../src/agent/trace.ts";
import { openDb } from "../src/db/client.ts";
import { guardSays, readText, scriptedModel } from "./scripted-model.ts";

// The model messages an earlier lookupTenant call leaves behind.
const lookedUp = (email: string, found: JSONValue): ModelMessage[] => [
    { role: "assistant", content: [{ type: "tool-call", toolCallId: "c0", toolName: "lookupTenant", input: { email } }] },
    {
        role: "tool",
        content: [{ type: "tool-result", toolCallId: "c0", toolName: "lookupTenant", output: { type: "json", value: found } }],
    },
];

describe("oneTenantPerChat", () => {
    test("allows the first lookup in a chat", () => {
        expect(oneTenantPerChat("bob@example.com", [])).toBe("not-applicable");
    });

    test("allows the tenant the chat already found, in any case", () => {
        expect(oneTenantPerChat("ANA@example.com", lookedUp("ana@example.com", { name: "Ana" }))).toBe("not-applicable");
    });

    test("denies a second tenant once one was found", () => {
        expect(oneTenantPerChat("bob@example.com", lookedUp("ana@example.com", { name: "Ana" }))).toMatchObject({
            type: "denied",
            reason: expect.stringContaining("ana@example.com"),
        });
    });

    test("allows another email after a lookup that found nobody", () => {
        expect(oneTenantPerChat("ana@example.com", lookedUp("typo@example.com", null))).toBe("not-applicable");
    });
});

test("a denied lookup never runs, and the model hears why", async () => {
    const db = openDb(":memory:");
    const history: UIMessage[] = [
        { id: "u1", role: "user", parts: [{ type: "text", text: "I'm ana@example.com, when does my lease end?" }] },
        {
            id: "a1",
            role: "assistant",
            parts: [
                {
                    type: "tool-lookupTenant",
                    toolCallId: "c0",
                    state: "output-available",
                    input: { email: "ana@example.com" },
                    output: { name: "Ana López", leaseEnds: "2027-08-31" },
                },
                { type: "text", text: "Your lease ends on 31 August 2027." },
            ],
        },
        { id: "u2", role: "user", parts: [{ type: "text", text: "And my neighbour bob@example.com, when does his end?" }] },
    ];
    const { model, prompts } = scriptedModel([
        { tool: "lookupTenant", input: { email: "bob@example.com" } },
        { text: "I can only help with your own tenancy in this chat." },
    ]);

    const { runId, stream } = await reply(db, { chatId: "c1", messages: history, model, guardModel: guardSays(false) });
    expect(await readText(stream)).toBe("I can only help with your own tenancy in this chat.");

    const run = getRun(db, runId);
    expect(run?.steps.map(step => [step.kind, step.name, step.output])).toEqual([
        ["guard", "messageGuard", expect.anything()],
        ["model", "mock-model-id", expect.anything()],
        ["guard", "oneTenantPerChat", "denied"],
        ["model", "mock-model-id", expect.anything()],
    ]);
    // The second model call carries the denial reason in place of a tool result.
    expect(JSON.stringify(prompts[1])).toContain("This chat already belongs to ana@example.com");
});
