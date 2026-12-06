"use client";

import { XIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { StepBody } from "@/components/step-detail";
import { stepLook } from "@/components/step-look";
import { dollars, outcomeColour, stepsCost, turnDurationMs, type Step, type Turn } from "@/lib/api";
import { rawStepLine } from "@/lib/step-lines";

const tokenTotal = (steps: Step[], side: "inputTokens" | "outputTokens") =>
    steps.reduce((sum, step) => sum + (step.kind === "model" ? (step[side] ?? 0) : 0), 0);

function timeline(turn: Turn) {
    const start = Date.parse(turn.startedAt);
    const stepEnds = turn.steps.map(step => Date.parse(step.startedAt) + step.durationMs);
    const end = Math.max(turn.endedAt ? Date.parse(turn.endedAt) : start, ...stepEnds);
    const span = Math.max(end - start, 1);
    return (step: Step) => ({
        left: `${((Date.parse(step.startedAt) - start) / span) * 100}%`,
        width: `${Math.max((step.durationMs / span) * 100, 0.5)}%`,
    });
}

function RunFacts({ turn }: { turn: Turn }) {
    const duration = turnDurationMs(turn);
    const facts = [
        duration === null ? "running" : `${duration} ms`,
        dollars(stepsCost(turn.steps)),
        `${tokenTotal(turn.steps, "inputTokens")} in · ${tokenTotal(turn.steps, "outputTokens")} out`,
        turn.model,
        `prompt ${turn.promptVersion}`,
    ];
    return (
        <p className="text-xs text-muted-foreground tabular-nums">
            <span className={turn.outcome ? outcomeColour[turn.outcome] : ""}>{turn.outcome ?? "running"}</span>
            {facts.map(fact => ` · ${fact}`)}
        </p>
    );
}

export function RunDebug({ turn, onClose }: { turn: Turn; onClose: () => void }) {
    const [selected, setSelected] = useState(0);
    const place = timeline(turn);
    const step = turn.steps[selected];

    return (
        <Dialog.Root open onOpenChange={open => open || onClose()}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-black/20" />
                <Dialog.Content
                    aria-describedby={undefined}
                    className="fixed inset-2 z-50 flex flex-col overflow-hidden rounded-lg border bg-background shadow-2xl md:inset-8"
                >
                    <header className="flex items-start gap-3 border-b px-4 py-3">
                        <div className="min-w-0">
                            <Dialog.Title className="text-sm font-medium">Run</Dialog.Title>
                            <RunFacts turn={turn} />
                        </div>
                        <Dialog.Close className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
                            <XIcon className="size-4" />
                        </Dialog.Close>
                    </header>
                    {turn.error && <p className="border-b bg-destructive/5 px-4 py-2 font-mono text-xs text-destructive">{turn.error}</p>}
                    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
                        <ol className="shrink-0 overflow-y-auto border-b p-2 md:w-96 md:border-r md:border-b-0">
                            {turn.steps.map((step, i) => {
                                const line = rawStepLine(step);
                                const look = stepLook(line);
                                return (
                                    <li key={i}>
                                        <button
                                            onClick={() => setSelected(i)}
                                            className={`grid w-full grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 rounded-md px-2 py-1.5 text-left hover:bg-muted ${i === selected ? "bg-muted" : ""}`}
                                        >
                                            <look.Icon className={`size-4 ${look.iconTone}`} />
                                            <span className="truncate text-sm">
                                                <span className={look.mono ? "font-mono" : "font-medium"}>{line.title}</span>
                                                <span className="text-muted-foreground"> {line.summary}</span>
                                            </span>
                                            <span className="text-xs text-muted-foreground tabular-nums">{step.durationMs} ms</span>
                                            <span className="relative col-start-2 col-end-4 h-1 rounded-full bg-muted-foreground/10">
                                                <span
                                                    className={`absolute inset-y-0 rounded-full ${line.failed ? "bg-destructive" : "bg-muted-foreground/50"}`}
                                                    style={place(step)}
                                                />
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                            {step && <StepBody step={step} decidedBy={null} />}
                        </div>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
