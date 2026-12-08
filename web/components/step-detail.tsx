import { cn } from "cn";
import type { ReactNode } from "react";
import { stepLook } from "@/components/step-look";
import { Item, ItemContent, ItemDescription, ItemGroup } from "@/components/ui/item";
import { SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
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
        <ItemGroup>
            {messages.map((message, i) => (
                <Item key={i} variant="outline" size="sm" role="listitem">
                    <ItemContent className="min-w-0">
                        <ItemDescription>{message.role}</ItemDescription>
                        {typeof message.content === "string" ? (
                            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.content}</p>
                        ) : (
                            message.content.map((part, j) =>
                                part.type === "text" && typeof part.text === "string" ? (
                                    <p key={j} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                                        {part.text}
                                    </p>
                                ) : (
                                    <Json key={j} value={part} />
                                )
                            )
                        )}
                    </ItemContent>
                </Item>
            ))}
        </ItemGroup>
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

function Reasoning({ step }: { step: ModelStep }) {
    return step.output.reasoning ? <p className="mb-2 text-sm whitespace-pre-wrap text-muted-foreground">{step.output.reasoning}</p> : null;
}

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
            <Reasoning step={step} />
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
    ["Tokens", `${step.inputTokens ?? "?"} in · ${step.outputTokens ?? "?"} out · ${step.reasoningTokens ?? "?"} reasoning`],
    ["Cost", dollars(step.cost)],
    ["Finish", step.finishReason],
];

function DecidedBy({ step }: { step: ModelStep }) {
    return (
        <Section label="Decided by">
            <Facts facts={modelFacts(step)} />
            <div className="mt-2">
                <Reasoning step={step} />
            </div>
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

const kindLabel = { guard: "Guard check", agent: "Model call", tool: "Tool call" };

export function StepDetail({ line }: { line: StepLine }) {
    const look = stepLook(line);
    return (
        <SheetContent className="gap-0 data-[side=right]:sm:max-w-xl">
            <SheetHeader className="border-b">
                <SheetTitle className={cn("flex items-center gap-2", look.mono && "font-mono")}>
                    <look.Icon className={cn("size-4", look.iconTone)} />
                    {line.title}
                </SheetTitle>
                <SheetDescription>{kindLabel[line.kind]}</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
                <StepBody step={line.step} decidedBy={line.decidedBy} />
            </div>
        </SheetContent>
    );
}
