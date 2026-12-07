import { BugIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "cn";
import { RunDebug } from "@/components/run-debug";
import { StepDetail } from "@/components/step-detail";
import { stepLook } from "@/components/step-look";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger } from "@/components/ui/dialog";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { Trace, TraceDescription, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace";
import { stepLines } from "@/lib/step-lines";
import { dollars, stepsCost, type Turn } from "@/lib/api";

export function TurnSteps({ turn }: { turn: Turn }) {
    return (
        <section className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium">Steps</h3>
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">{dollars(stepsCost(turn.steps))}</span>
                <Dialog>
                    <DialogTrigger asChild>
                        <Button variant="ghost" size="icon-sm" title="Debug this run" className="-mr-1.5">
                            <BugIcon />
                            <span className="sr-only">Debug this run</span>
                        </Button>
                    </DialogTrigger>
                    <RunDebug turn={turn} />
                </Dialog>
            </div>
            <Trace>
                {stepLines(turn.steps).map((line, i) => {
                    const look = stepLook(line);
                    return (
                        <Sheet key={i}>
                            <SheetTrigger>
                                <TraceLine status={line.failed ? "error" : undefined}>
                                    <TraceIcon className={look.iconTone}>
                                        <look.Icon />
                                    </TraceIcon>
                                    <TraceTitle className={cn("shrink-0", look.mono && "font-mono")}>{line.title}</TraceTitle>
                                    <TraceDescription className="min-w-0 shrink truncate">{line.summary}</TraceDescription>
                                    <TraceIcon>
                                        <ChevronRightIcon />
                                    </TraceIcon>
                                </TraceLine>
                            </SheetTrigger>
                            <StepDetail line={line} />
                        </Sheet>
                    );
                })}
            </Trace>
        </section>
    );
}
