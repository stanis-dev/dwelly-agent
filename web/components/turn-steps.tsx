"use client";

import { BugIcon } from "lucide-react";
import { useState } from "react";
import { RunDebug } from "@/components/run-debug";
import { StepDetail } from "@/components/step-detail";
import { stepLook } from "@/components/step-look";
import { stepLines, type StepLine } from "@/lib/step-lines";
import { dollars, stepsCost, type Turn } from "@/lib/api";

export function TurnSteps({ turn }: { turn: Turn }) {
    const { steps } = turn;
    const [open, setOpen] = useState<StepLine | null>(null);
    const [debugging, setDebugging] = useState(false);

    return (
        <section>
            <div className="flex h-8 items-center gap-2 px-2">
                <h3 className="text-sm font-medium">Steps</h3>
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">{dollars(stepsCost(steps))}</span>
                <button
                    onClick={() => setDebugging(true)}
                    title="Debug this run"
                    aria-label="Debug this run"
                    className="-mr-1 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                    <BugIcon className="size-4" />
                </button>
            </div>
            <ol className="mt-1 flex flex-col">
                {stepLines(steps).map((line, i) => {
                    const look = stepLook(line);
                    return (
                        <li key={i}>
                            <button
                                onClick={() => setOpen(line)}
                                className={`grid w-full grid-cols-[16px_6rem_minmax(0,1fr)] items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted ${line.failed ? "bg-destructive/5 shadow-[inset_2px_0_0_var(--color-destructive)]" : ""}`}
                            >
                                <look.Icon className={`size-4 ${look.iconTone}`} />
                                <span className={`truncate text-sm ${look.mono ? "font-mono" : "font-medium"}`}>{line.title}</span>
                                <span className={`truncate text-sm ${line.failed ? "text-destructive" : "text-muted-foreground"}`}>{line.summary}</span>
                            </button>
                        </li>
                    );
                })}
            </ol>
            {open && <StepDetail line={open} onClose={() => setOpen(null)} />}
            {debugging && <RunDebug turn={turn} onClose={() => setDebugging(false)} />}
        </section>
    );
}
