"use client";

import { useChat } from "@ai-sdk/react";
import { getToolName, isToolUIPart } from "ai";
import type { DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import { ArrowUpIcon } from "lucide-react";
import { useState } from "react";
import { Streamdown } from "streamdown";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
    InputGroup,
    InputGroupAddon,
    InputGroupButton,
    InputGroupTextarea,
} from "@/components/ui/input-group";
import { Message, MessageContent } from "@/components/ui/message";
import {
    MessageScroller,
    MessageScrollerButton,
    MessageScrollerContent,
    MessageScrollerItem,
    MessageScrollerProvider,
    MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Spinner } from "@/components/ui/spinner";

// The server stamps each reply with the run that produced it, and the message guard's category if it flagged
// the question (see ReplyMetadata in src/agent/reply.ts).
type ChatMessage = UIMessage<{ runId: string; flagged?: string }>;

const textOf = (message: ChatMessage) =>
    message.parts.map(part => (part.type === "text" ? part.text : "")).join("");

// One muted line per tool call: name, input, then the output once it arrives.
function ToolCall({ part }: { part: ToolUIPart | DynamicToolUIPart }) {
    const result =
        part.state === "output-available"
            ? JSON.stringify(part.output)
            : part.state === "output-error"
              ? `error: ${part.errorText}`
              : part.state === "output-denied"
                ? `denied: ${part.approval.reason ?? "no reason given"}`
                : "…";
    return (
        <p className="font-mono text-xs text-muted-foreground wrap-break-word">
            {getToolName(part)}({JSON.stringify(part.input)}) → {result}
        </p>
    );
}

// useChat() posts to /api/chat; next.config.ts passes that on to the Express server.
export default function Chat() {
    const { messages, sendMessage, status, error } = useChat<ChatMessage>();
    const [input, setInput] = useState("");
    const busy = status === "submitted" || status === "streaming";

    function send() {
        if (!input.trim() || busy) return;
        sendMessage({ text: input });
        setInput("");
    }

    return (
        <main className="mx-auto flex h-full max-w-3xl flex-col gap-3 p-4">
            <MessageScrollerProvider autoScroll>
                <MessageScroller className="flex-1">
                    <MessageScrollerViewport>
                        <MessageScrollerContent className="py-4">
                            {messages.map((message, i) => (
                                <MessageScrollerItem
                                    key={message.id}
                                    messageId={message.id}
                                    scrollAnchor={message.role === "user"}
                                >
                                    {message.role === "user" ? (
                                        <Message align="end">
                                            <MessageContent>
                                                <Bubble align="end" variant="muted">
                                                    <BubbleContent className="whitespace-pre-wrap">
                                                        {textOf(message)}
                                                    </BubbleContent>
                                                </Bubble>
                                            </MessageContent>
                                        </Message>
                                    ) : (
                                        <Message>
                                            <MessageContent>
                                                {message.parts.map((part, j) => {
                                                    if (part.type === "text")
                                                        return (
                                                            <Streamdown
                                                                key={j}
                                                                isAnimating={
                                                                    status === "streaming" &&
                                                                    i === messages.length - 1
                                                                }
                                                            >
                                                                {part.text}
                                                            </Streamdown>
                                                        );
                                                    if (isToolUIPart(part))
                                                        return <ToolCall key={j} part={part} />;
                                                    return null;
                                                })}
                                                {message.metadata?.flagged && (
                                                    <p className="text-xs text-destructive">
                                                        flagged: {message.metadata.flagged}
                                                    </p>
                                                )}
                                                {message.metadata?.runId && (
                                                    <a
                                                        href={`/runs/${message.metadata.runId}`}
                                                        target="_blank"
                                                        className="text-xs text-muted-foreground underline"
                                                    >
                                                        trace
                                                    </a>
                                                )}
                                            </MessageContent>
                                        </Message>
                                    )}
                                </MessageScrollerItem>
                            ))}
                            {status === "submitted" && (
                                <Spinner className="text-muted-foreground" />
                            )}
                        </MessageScrollerContent>
                    </MessageScrollerViewport>
                    <MessageScrollerButton />
                </MessageScroller>
            </MessageScrollerProvider>

            {error && <p className="text-sm text-destructive">{error.message}</p>}

            <form
                onSubmit={event => {
                    event.preventDefault();
                    send();
                }}
            >
                <InputGroup>
                    <InputGroupTextarea
                        value={input}
                        onChange={event => setInput(event.target.value)}
                        onKeyDown={event => {
                            // Enter sends, Shift+Enter adds a line.
                            if (event.key === "Enter" && !event.shiftKey) {
                                event.preventDefault();
                                send();
                            }
                        }}
                        placeholder="Message the agent"
                        autoFocus
                    />
                    <InputGroupAddon align="block-end">
                        <InputGroupButton
                            type="submit"
                            variant="default"
                            size="icon-xs"
                            className="ml-auto"
                            disabled={busy || !input.trim()}
                        >
                            <ArrowUpIcon />
                            <span className="sr-only">Send</span>
                        </InputGroupButton>
                    </InputGroupAddon>
                </InputGroup>
            </form>
        </main>
    );
}
