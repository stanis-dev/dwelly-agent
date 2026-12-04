"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

// Mirrors GET /evals and POST /evals/:id/run in src/app.ts.
type Case = { id: string; name: string; message: string; expectations: string[] };
type Result = {
    runId: string;
    text: string;
    passed: boolean;
    expectations: { name: string; passed: boolean }[];
};

export default function Evals() {
    const [cases, setCases] = useState<Case[]>([]);
    const [results, setResults] = useState<Record<string, Result | "running" | Error>>({});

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

    return (
        <main className="mx-auto max-w-3xl p-4">
            <div className="mb-4 flex items-center gap-2">
                <h1 className="text-lg font-medium">Evals</h1>
                <Button size="sm" className="ml-auto" onClick={() => cases.forEach(c => run(c.id))}>
                    Run all
                </Button>
            </div>

            <ol className="flex flex-col gap-3">
                {cases.map(c => {
                    const result = results[c.id];
                    const done = result && result !== "running" && !(result instanceof Error) ? result : undefined;
                    return (
                        <li key={c.id} className="rounded-lg border p-3">
                            <div className="flex items-center gap-2">
                                <span className="font-medium">{c.name}</span>
                                {done && (
                                    <span className={done.passed ? "text-sm text-green-600 dark:text-green-400" : "text-sm text-destructive"}>
                                        {done.passed ? "passed" : "failed"}
                                    </span>
                                )}
                                <Button size="sm" variant="outline" className="ml-auto" disabled={result === "running"} onClick={() => run(c.id)}>
                                    {result === "running" ? <Spinner /> : "Run"}
                                </Button>
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">Tenant: {c.message}</p>

                            <ul className="mt-2 flex flex-col gap-1 text-sm">
                                {c.expectations.map(name => {
                                    const passed = done?.expectations.find(e => e.name === name)?.passed;
                                    return (
                                        <li key={name} className="flex items-center gap-2">
                                            {passed === undefined ? (
                                                <span className="size-4 text-center text-muted-foreground">·</span>
                                            ) : passed ? (
                                                <CheckIcon className="size-4 text-green-600 dark:text-green-400" />
                                            ) : (
                                                <XIcon className="size-4 text-destructive" />
                                            )}
                                            {name}
                                        </li>
                                    );
                                })}
                            </ul>

                            {done && (
                                <p className="mt-2 text-sm">
                                    Agent: {done.text}{" "}
                                    <a href={`/runs/${done.runId}`} target="_blank" className="text-xs text-muted-foreground underline">
                                        trace
                                    </a>
                                </p>
                            )}
                            {result instanceof Error && <p className="mt-2 text-sm text-destructive">{result.message}</p>}
                        </li>
                    );
                })}
            </ol>
        </main>
    );
}
