import { ChevronRightIcon } from "lucide-react";
import { dollars, type Step } from "@/lib/api";

function Json({ label, value }: { label: string; value: unknown }) {
    if (value == null) return null;
    return (
        <details className="group">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-xs text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <ChevronRightIcon className="size-3 transition-transform group-open:rotate-90" />
                {label}
            </summary>
            <pre className="mt-1 mb-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(value, null, 2)}</pre>
        </details>
    );
}

export function TurnSteps({ steps }: { steps: Step[] }) {
    return (
        <ol className="mt-3 divide-y border-y">
            {steps.map((step, i) => (
                <li key={i} className="py-2">
                    <div className="flex items-baseline gap-2">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground">{step.kind}</span>
                        <span className="text-sm font-medium">{step.name}</span>
                        {step.finishReason && <span className="text-xs text-muted-foreground">→ {step.finishReason}</span>}
                        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                            {step.durationMs} ms
                            {step.cost != null && ` · ${dollars(step.cost)}`}
                        </span>
                    </div>
                    <div className="pl-14">
                        {step.error && <p className="mt-1 text-xs text-destructive">{step.error}</p>}
                        <div className="mt-1 flex flex-col gap-1">
                            <Json label="input" value={step.input} />
                            <Json label="output" value={step.output} />
                        </div>
                    </div>
                </li>
            ))}
        </ol>
    );
}
