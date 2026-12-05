import type { ModelMessage, ToolApprovalStatus } from "ai";

export function oneTenantPerChat(email: string, messages: ModelMessage[]): ToolApprovalStatus {
    const found = tenantsFound(messages);
    if (found.length === 0 || found.includes(email.toLowerCase())) return "not-applicable";
    return {
        type: "denied",
        reason: `This chat already belongs to ${found[0]}. Data for another tenant needs its own chat.`,
    };
}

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
