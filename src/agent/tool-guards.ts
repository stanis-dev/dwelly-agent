import type { ModelMessage, ToolApprovalStatus } from "ai";

// Guards are business rules checked in code before a tool runs. reply.ts hooks them into streamText's
// toolApproval. A denied call never runs: the model gets the reason instead of a result and answers around it.

// Rule: one chat, one tenant. Once lookupTenant has found a tenant in this chat, lookups for any other
// email are denied, so nobody can fish for other tenants' data by trying emails.
export function oneTenantPerChat(email: string, messages: ModelMessage[]): ToolApprovalStatus {
    const found = tenantsFound(messages);
    if (found.length === 0 || found.includes(email.toLowerCase())) return "not-applicable";
    return {
        type: "denied",
        reason: `This chat already belongs to ${found[0]}. Data for another tenant needs its own chat.`,
    };
}

// Emails that earlier lookupTenant calls in these messages found a tenant for.
// The history comes from the browser for now; once chats live in the database (case state), read it there.
function tenantsFound(messages: ModelMessage[]): string[] {
    const emailByCall = new Map<string, string>();
    const found: string[] = [];
    for (const message of messages) {
        if (typeof message.content === "string") continue;
        for (const part of message.content) {
            if (part.type === "tool-call" && part.toolName === "lookupTenant") {
                emailByCall.set(part.toolCallId, String((part.input as { email: string }).email).toLowerCase());
            }
            if (part.type === "tool-result" && part.toolName === "lookupTenant") {
                const email = emailByCall.get(part.toolCallId);
                const hit = part.output.type === "json" && part.output.value !== null;
                if (email && hit) found.push(email);
            }
        }
    }
    return found;
}
