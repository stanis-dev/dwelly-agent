"use client";

import { XIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import type { ReactNode } from "react";
import { stepLook } from "@/components/step-look";
import type { StepLine } from "@/lib/step-lines";
import { dollars, guardName, guardVerdict, timeOfDay, type Message, type ModelStep, type Step, type ToolStep } from "@/lib/api";

function Json({ value }: { value: unknown }) {
    return (
        <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
            {JSON.stringify(value, null, 2)}
        </pre>
    );
}

function Section({ label, children }: { label: string; children: ReactNode }) {
    return (
        <section className="mt-5">
            <h3 className="mb-1.5 text-xs text-muted-foreground">{label}</h3>
            {children}
        </section>
    );
}

function Messages({ messages }: { messages: Message[] }) {
    return (
        <div className="flex flex-col gap-2">
            {messages.map((message, i) => (
                <div key={i} className="rounded-md border px-3 py-2">
                    <p className="text-xs text-muted-foreground">{message.role}</p>
                    {typeof message.content === "string" ? (
                        <p className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
                    ) : (
                        message.content.map((part, j) =>
                            part.type === "text" && typeof part.text === "string" ? (
                                <p key={j} className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                                    {part.text}
                                </p>
                            ) : (
                                <div key={j} className="mt-1">
                                    <Json value={part} />
                                </div>
                            )
                        )
                    )}
                </div>
            ))}
        </div>
    );
}

function Facts({ facts }: { facts: [string, ReactNode][] }) {
    return (
        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm">
            {facts.map(([label, value]) => (
                <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

const timing = (step: Step): [string, ReactNode][] => [
    ["Started", timeOfDay(step.startedAt)],
    ["Duration", `${step.durationMs} ms`],
];

const toolFacts = (step: ToolStep): [string, ReactNode][] =>
    step.error === null
        ? timing(step)
        : [
              ...timing(step),
              [
                  "Error",
                  <span key="error" className="text-destructive">
                      {step.error}
                  </span>,
              ],
          ];

function ModelOutput({ step }: { step: ModelStep }) {
    const verdict = step.name === guardName ? guardVerdict(step) : null;
    if (verdict) {
        return (
            <Facts
                facts={[
                    ["Flagged", verdict.flagged ? "yes" : "no"],
                    ["Category", verdict.category],
                    ["Reason", verdict.reason],
                ]}
            />
        );
    }
    return (
        <>
            {step.output.text && <p className="text-sm whitespace-pre-wrap">{step.output.text}</p>}
            {step.output.toolCalls.map((call, i) => (
                <div key={i} className="mt-2">
                    <p className="mb-1 font-mono text-xs">{call.tool}</p>
                    <Json value={call.input} />
                </div>
            ))}
        </>
    );
}

const modelFacts = (step: ModelStep): [string, ReactNode][] => [
    ["Model", step.model],
    ...timing(step),
    ["Tokens", `${step.inputTokens ?? "?"} in · ${step.outputTokens ?? "?"} out`],
    ["Cost", dollars(step.cost)],
    ["Finish", step.finishReason],
];

function DecidedBy({ step }: { step: ModelStep }) {
    return (
        <Section label="Decided by">
            <Facts facts={modelFacts(step)} />
            {step.output.text && <p className="mt-2 text-sm whitespace-pre-wrap">{step.output.text}</p>}
            <div className="mt-3">
                <Messages messages={step.input} />
            </div>
        </Section>
    );
}

export function StepBody({ step, decidedBy }: { step: Step; decidedBy: ModelStep | null }) {
    if (step.kind === "tool") {
        return (
            <>
                <Facts facts={toolFacts(step)} />
                <Section label="Input">
                    <Json value={step.input} />
                </Section>
                <Section label="Output">
                    <Json value={step.output} />
                </Section>
                {decidedBy && <DecidedBy step={decidedBy} />}
            </>
        );
    }
    return (
        <>
            <Facts facts={modelFacts(step)} />
            <Section label="Output">
                <ModelOutput step={step} />
            </Section>
            <Section label="Input">
                <Messages messages={step.input} />
            </Section>
        </>
    );
}

export function StepDetail({ line, onClose }: { line: StepLine; onClose: () => void }) {
    const look = stepLook(line);
    return (
        <Dialog.Root open onOpenChange={open => open || onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-black/10" />
                <Dialog.Content
                    aria-describedby={undefined}
                    className="fixed inset-y-0 right-0 z-50 flex w-[min(36rem,100vw)] flex-col border-l bg-background shadow-xl"
                >
                    <header className="flex items-center gap-2 border-b px-4 py-3">
                        <look.Icon className={`size-4 ${look.iconTone}`} />
                        <Dialog.Title className={`text-sm ${look.mono ? "font-mono" : "font-medium"}`}>{line.title}</Dialog.Title>
                        <Dialog.Close className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
                            <XIcon className="size-4" />
                        </Dialog.Close>
                    </header>
                    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                        <StepBody step={line.step} decidedBy={line.decidedBy} />
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
