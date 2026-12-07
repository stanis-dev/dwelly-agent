import { cn } from "cn";
import { CircleAlertIcon } from "lucide-react";
import { OutcomeBadge } from "@/components/outcome-badge";
import { StepBody } from "@/components/step-detail";
import { stepLook } from "@/components/step-look";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dollars, stepsCost, turnDurationMs, type Step, type Turn } from "@/lib/api";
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

function runFacts(turn: Turn) {
    const duration = turnDurationMs(turn);
    return [
        duration === null ? "running" : `${duration} ms`,
        dollars(stepsCost(turn.steps)),
        `${tokenTotal(turn.steps, "inputTokens")} in · ${tokenTotal(turn.steps, "outputTokens")} out`,
        turn.model,
        `prompt ${turn.promptVersion}`,
    ];
}

export function RunDebug({ turn }: { turn: Turn }) {
    const place = timeline(turn);

    return (
        <DialogContent className="flex h-[calc(100dvh-4rem)] max-w-[calc(100%-4rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[calc(100%-4rem)]">
            <DialogHeader className="border-b p-4">
                <DialogTitle className="flex items-center gap-2">
                    Run
                    <OutcomeBadge outcome={turn.outcome} />
                </DialogTitle>
                <DialogDescription className="tabular-nums">{runFacts(turn).join(" · ")}</DialogDescription>
            </DialogHeader>
            {turn.error && (
                <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
                    <CircleAlertIcon />
                    <AlertTitle>Run failed</AlertTitle>
                    <AlertDescription>{turn.error}</AlertDescription>
                </Alert>
            )}
            <Tabs orientation="vertical" defaultValue="0" className="min-h-0 flex-1 gap-0">
                <div className="w-96 shrink-0 overflow-y-auto border-r p-2">
                    <TabsList variant="line" className="w-full">
                        {turn.steps.map((step, i) => {
                            const line = rawStepLine(step);
                            const look = stepLook(line);
                            return (
                                <TabsTrigger key={i} value={String(i)} className="h-auto py-1.5">
                                    <span className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-left">
                                        <look.Icon className={look.iconTone} />
                                        <span className="truncate">
                                            <span className={cn(look.mono && "font-mono")}>{line.title}</span>
                                            <span className="font-normal text-muted-foreground"> {line.summary}</span>
                                        </span>
                                        <span className="text-xs font-normal text-muted-foreground tabular-nums">{step.durationMs} ms</span>
                                        <span className="relative col-start-2 col-end-4 h-1 rounded-full bg-muted-foreground/10">
                                            <span
                                                className={cn("absolute inset-y-0 rounded-full", line.failed ? "bg-destructive" : "bg-muted-foreground/50")}
                                                style={place(step)}
                                            />
                                        </span>
                                    </span>
                                </TabsTrigger>
                            );
                        })}
                    </TabsList>
                </div>
                {turn.steps.map((step, i) => (
                    <TabsContent key={i} value={String(i)} className="min-w-0 overflow-y-auto px-5 py-4">
                        <StepBody step={step} decidedBy={null} />
                    </TabsContent>
                ))}
            </Tabs>
        </DialogContent>
    );
}
