"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useState, type PointerEvent } from "react";
import { RunSteps } from "@/components/run-steps";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { runMs, tokens, type Run, type Step } from "@/lib/api";

// Mirrors GET /evals and POST /evals/:id/run in src/app.ts.
type Case = { id: string; name: string; message: string; expectations: string[] };
type Result = {
    text: string;
    passed: boolean;
    expectations: { name: string; passed: boolean }[];
    run: Run & { steps: Step[] };
};
// What the page knows about one case's latest run. Undefined until the case has run.
type RunState = Result | "running" | Error | undefined;

const finished = (state: RunState) => (state && state !== "running" && !(state instanceof Error) ? state : undefined);

// A tick or a cross, or a dot while there is no verdict.
function Mark({ passed }: { passed: boolean | undefined }) {
    if (passed === undefined) return <span className="size-4 shrink-0 text-center text-muted-foreground">·</span>;
    return passed ? (
        <CheckIcon className="size-4 shrink-0 text-green-600 dark:text-green-400" />
    ) : (
        <XIcon className="size-4 shrink-0 text-destructive" />
    );
}

// The main area: one case's message, its expectations, and the latest run's reply and log.
function CaseDetail({ evalCase, state, onRun }: { evalCase: Case; state: RunState; onRun: () => void }) {
    const done = finished(state);
    return (
        <section className="min-w-0 max-w-3xl flex-1 overflow-y-auto p-4">
            <div className="flex items-center gap-2">
                <h2 className="font-medium">{evalCase.name}</h2>
                {done && (
                    <span className={done.passed ? "text-sm text-green-600 dark:text-green-400" : "text-sm text-destructive"}>
                        {done.passed ? "passed" : "failed"}
                    </span>
                )}
                <Button size="sm" variant="outline" className="ml-auto" disabled={state === "running"} onClick={onRun}>
                    {state === "running" ? <Spinner /> : "Run"}
                </Button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Tenant: {evalCase.message}</p>

            <ul className="mt-2 flex flex-col gap-1 text-sm">
                {evalCase.expectations.map(name => (
                    <li key={name} className="flex items-center gap-2">
                        <Mark passed={done?.expectations.find(e => e.name === name)?.passed} />
                        {name}
                    </li>
                ))}
            </ul>

            {done && (
                <p className="mt-2 text-sm">
                    Agent: {done.text}{" "}
                    <a href={`/runs/${done.run.id}`} target="_blank" className="text-xs text-muted-foreground underline">
                        trace
                    </a>
                </p>
            )}
            {state instanceof Error && <p className="mt-2 text-sm text-destructive">{state.message}</p>}

            {done && (
                <div className="mt-6">
                    <h3 className="text-sm font-medium">Run log</h3>
                    <p className="text-xs text-muted-foreground">
                        {done.run.outcome ?? "running"}
                        {runMs(done.run) != null && ` · ${runMs(done.run)} ms`}
                        {done.run.inputTokens != null && ` · ${tokens(done.run.inputTokens, done.run.outputTokens)} tokens`}
                    </p>
                    <RunSteps steps={done.run.steps} />
                </div>
            )}
        </section>
    );
}

export default function Evals() {
    const [cases, setCases] = useState<Case[]>([]);
    const [results, setResults] = useState<Record<string, RunState>>({});
    const [selectedId, setSelectedId] = useState<string>();
    const [sidebarWidth, setSidebarWidth] = useState(317);

    useEffect(() => {
        fetch("/api/evals")
            .then(res => res.json())
            .then(setCases);
    }, []);

    async function run(id: string) {
        setResults(r => ({ ...r, [id]: "running" }));
        try {
            const res = await fetch(`/api/evals/${id}/run`, { method: "POST" });
            if (!res.ok) throw new Error(`run answered ${res.status}`);
            const result: Result = await res.json();
            setResults(r => ({ ...r, [id]: result }));
        } catch (error) {
            setResults(r => ({ ...r, [id]: error as Error }));
        }
    }

    // Dragging the sidebar's right edge sets its width. The sidebar starts at the window's left edge,
    // so the pointer's x is the new width.
    function dragSidebarEdge(event: PointerEvent<HTMLDivElement>) {
        if (event.buttons === 1) setSidebarWidth(Math.min(640, Math.max(200, event.clientX)));
    }

    // The first case shows until another one is clicked.
    const selected = cases.find(c => c.id === selectedId) ?? cases[0];

    return (
        <main className="flex h-full">
            <aside style={{ width: sidebarWidth }} className="flex shrink-0 flex-col gap-1 overflow-y-auto p-3">
                <div className="mb-2 flex items-center">
                    <h1 className="text-lg font-medium">Evals</h1>
                    <Button size="sm" className="ml-auto" onClick={() => cases.forEach(c => run(c.id))}>
                        Run all
                    </Button>
                </div>
                {cases.map(c => {
                    const state = results[c.id];
                    return (
                        <button
                            key={c.id}
                            onClick={() => setSelectedId(c.id)}
                            title={c.name}
                            className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${c.id === selected?.id ? "bg-muted" : ""}`}
                        >
                            {state === "running" ? (
                                <Spinner className="shrink-0" />
                            ) : (
                                <Mark passed={state instanceof Error ? false : finished(state)?.passed} />
                            )}
                            <span className="truncate">{c.name}</span>
                        </button>
                    );
                })}
            </aside>
            <div
                role="separator"
                aria-orientation="vertical"
                onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={dragSidebarEdge}
                className="w-1.5 shrink-0 cursor-col-resize select-none border-l hover:bg-muted"
            />
            {selected && <CaseDetail evalCase={selected} state={results[selected.id]} onRun={() => run(selected.id)} />}
        </main>
    );
}
