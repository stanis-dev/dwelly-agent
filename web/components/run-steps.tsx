import { tokens, type Step } from "@/lib/api";

function Json({ label, value, open }: { label: string; value: unknown; open: boolean }) {
    if (value == null) return null;
    return (
        <details open={open} className="mt-2">
            <summary className="cursor-pointer text-xs text-muted-foreground">{label}</summary>
            <pre className="mt-1 overflow-x-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(value, null, 2)}</pre>
        </details>
    );
}

// A run's log: every guard verdict, model call and tool call in order, each with its input and output.
// The run page and the evals page both show it.
export function RunSteps({ steps }: { steps: Step[] }) {
    return (
        <ol className="mt-4 flex flex-col gap-3">
            {steps.map(step => (
                <li key={step.id} className="rounded-lg border p-3">
                    <div className="flex items-baseline gap-2 text-sm">
                        <span className="font-mono text-xs uppercase text-muted-foreground">{step.kind}</span>
                        <span className="font-medium">{step.name}</span>
                        {step.finishReason && <span className="text-xs text-muted-foreground">→ {step.finishReason}</span>}
                        <span className="ml-auto text-xs text-muted-foreground">
                            {step.durationMs} ms
                            {step.inputTokens != null && ` · ${tokens(step.inputTokens, step.outputTokens)}`}
                        </span>
                    </div>
                    {step.error && <p className="mt-2 text-sm text-destructive">{step.error}</p>}
                    {/* A model step's input is the whole conversation so far, so it starts folded. */}
                    <Json label="input" value={step.input} open={step.kind === "tool"} />
                    <Json label="output" value={step.output} open />
                </li>
            ))}
        </ol>
    );
}
