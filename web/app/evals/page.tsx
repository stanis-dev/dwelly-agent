"use client";

import { CheckIcon, CircleIcon, CodeIcon, MailIcon, ScaleIcon, WrenchIcon, XIcon } from "lucide-react";
import { useEffect, useState, type PointerEvent } from "react";
import { TurnSteps } from "@/components/turn-steps";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { dollars, outcomeColour, turnCost, turnDurationMs, type Turn } from "@/lib/api";

type ScenarioEvent = {
    type: string;
    channel: string;
    actor: { name: string; role: string } | null;
    text: string;
};
type ToolCheck = { kind: "tool"; name: string; tool: string; params: Record<string, unknown>; returns?: Record<string, unknown>; calls: "some" | "only" | number };
type Expectation = ToolCheck | { kind: "code"; name: string };
type Verdict = Expectation & { passed: boolean; reason?: string };
type Scenario = { id: string; group: string; name: string; event: ScenarioEvent; expectations: Expectation[] };
type Result = {
    text: string;
    passed: boolean;
    expectations: Verdict[];
    turn: Turn;
};
type RunState = Result | "running" | Error | undefined;

const finished = (state: RunState) =>
    state && state !== "running" && !(state instanceof Error) ? state : undefined;

function VerdictMark({ passed }: { passed: boolean | undefined }) {
    if (passed === undefined)
        return <CircleIcon className="size-4 shrink-0 text-muted-foreground/50" />;
    return passed ? (
        <CheckIcon className="size-4 shrink-0 text-green-600 dark:text-green-400" />
    ) : (
        <XIcon className="size-4 shrink-0 text-destructive" />
    );
}

function IncomingEvent({ event }: { event: ScenarioEvent }) {
    return (
        <div className="mt-3">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MailIcon className="size-3.5" />
                Incoming {event.channel} · {event.type}
            </p>
            <div className="mt-1.5 rounded-lg border bg-muted/40 px-3 py-2">
                {event.actor && (
                    <p className="text-sm font-medium">
                        {event.actor.name}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                            {event.actor.role}
                        </span>
                    </p>
                )}
                <p className="mt-1 text-sm">{event.text}</p>
            </div>
        </div>
    );
}

const isJudged = (value: unknown): value is { $judge: string } => typeof value === "object" && value !== null && "$judge" in value;

function Value({ value }: { value: unknown }) {
    if (isJudged(value))
        return (
            <span className="font-sans text-violet-700 dark:text-violet-300">
                <ScaleIcon className="mr-1 inline size-3 align-[-1px]" />
                {value.$judge}
            </span>
        );
    return <span className="text-amber-700 dark:text-amber-300">{JSON.stringify(value)}</span>;
}

function Pairs({ of }: { of: Record<string, unknown> }) {
    const entries = Object.entries(of);
    return entries.map(([key, value], i) => (
        <div key={key} className="pl-4">
            {key}
            <span className="text-muted-foreground">: </span>
            <Value value={value} />
            {i < entries.length - 1 && <span className="text-muted-foreground">,</span>}
        </div>
    ));
}

const callsLabel = (calls: ToolCheck["calls"]) =>
    calls === "some" ? "" : calls === "only" ? "every call" : calls === 0 ? "never" : calls === 1 ? "once" : `${calls} times`;

function ExpectedCall({ check }: { check: ToolCheck }) {
    const hasParams = Object.keys(check.params).length > 0;
    const arrow = check.returns && <span className="text-muted-foreground"> → {"{"}</span>;
    return (
        <span className="flex items-start gap-2">
            <code className="block rounded bg-muted px-2 py-0.5 font-mono text-xs leading-5">
                <div>
                    <span className="font-medium">{check.tool}</span>
                    <span className="text-muted-foreground">{hasParams ? "(" : "()"}</span>
                    {!hasParams && arrow}
                </div>
                {hasParams && (
                    <>
                        <Pairs of={check.params} />
                        <div>
                            <span className="text-muted-foreground">)</span>
                            {arrow}
                        </div>
                    </>
                )}
                {check.returns && (
                    <>
                        <Pairs of={check.returns} />
                        <div className="text-muted-foreground">{"}"}</div>
                    </>
                )}
            </code>
            {callsLabel(check.calls) && <span className="text-xs leading-6 text-muted-foreground">{callsLabel(check.calls)}</span>}
        </span>
    );
}

const headings = {
    tool: { Icon: WrenchIcon, label: "Tool calls" },
    code: { Icon: CodeIcon, label: "Code checks" },
};

function Expectations({ kind, expectations, verdicts }: { kind: Expectation["kind"]; expectations: Expectation[]; verdicts?: Verdict[] }) {
    const ofKind = expectations.filter(e => e.kind === kind);
    if (!ofKind.length) return null;
    const { Icon, label } = headings[kind];
    return (
        <div className="mt-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" />
                {label}
            </p>
            <ul className="mt-1.5 flex flex-col gap-1.5">
                {ofKind.map(e => {
                    const verdict = verdicts?.find(v => v.name === e.name);
                    return (
                        <li key={e.name} className="flex items-start gap-2">
                            <span className="flex h-5 items-center">
                                <VerdictMark passed={verdict?.passed} />
                            </span>
                            <div className="min-w-0">
                                {e.kind === "tool" ? (
                                    <ExpectedCall check={e} />
                                ) : (
                                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{e.name}</code>
                                )}
                                {verdict?.reason && <p className="text-xs text-muted-foreground">{verdict.reason}</p>}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function ScenarioDetail({
    scenario,
    state,
    onRun,
}: {
    scenario: Scenario;
    state: RunState;
    onRun: () => void;
}) {
    const done = finished(state);
    return (
        <section className="min-w-0 flex-1 overflow-y-auto py-6 pl-6">
            <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium">{scenario.name}</h2>
                {done && (
                    <span
                        className={
                            done.passed
                                ? "text-xs text-green-600 dark:text-green-400"
                                : "text-xs text-destructive"
                        }
                    >
                        {done.passed ? "passed" : "failed"}
                    </span>
                )}
                <Button
                    size="sm"
                    variant="outline"
                    className="ml-auto"
                    disabled={state === "running"}
                    onClick={onRun}
                >
                    {state === "running" ? <Spinner /> : "Run"}
                </Button>
            </div>
            <IncomingEvent event={scenario.event} />

            <Expectations kind="tool" expectations={scenario.expectations} verdicts={done?.expectations} />
            <Expectations kind="code" expectations={scenario.expectations} verdicts={done?.expectations} />

            {done && (
                <p className="mt-3 text-sm">
                    Agent: {done.text}{" "}
                    <a
                        href={`/sessions/${done.turn.sessionId}#${done.turn.id}`}
                        target="_blank"
                        className="text-xs text-muted-foreground hover:text-foreground"
                    >
                        trace
                    </a>
                </p>
            )}
            {state instanceof Error && (
                <p className="mt-2 text-sm text-destructive">{state.message}</p>
            )}

            {done && (
                <div className="mt-8 border-t pt-6">
                    <h3 className="text-sm font-medium">Steps</h3>
                    <p className="text-xs text-muted-foreground tabular-nums">
                        <span className={done.turn.outcome ? outcomeColour[done.turn.outcome] : ""}>
                            {done.turn.outcome ?? "running"}
                        </span>
                        {turnDurationMs(done.turn) != null && ` · ${turnDurationMs(done.turn)} ms`}
                        {turnCost(done.turn) != null && ` · ${dollars(turnCost(done.turn))}`}
                    </p>
                    <TurnSteps steps={done.turn.steps} />
                </div>
            )}
        </section>
    );
}

export default function Evals() {
    const [scenarios, setScenarios] = useState<Scenario[]>([]);
    const [results, setResults] = useState<Record<string, RunState>>({});
    const [selectedId, setSelectedId] = useState<string>();
    const [sidebarWidth, setSidebarWidth] = useState(280);

    useEffect(() => {
        fetch("/api/evals")
            .then(res => res.json())
            .then(setScenarios);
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

    function dragSidebarEdge(event: PointerEvent<HTMLDivElement>) {
        const left = event.currentTarget.previousElementSibling?.getBoundingClientRect().left ?? 0;
        if (event.buttons === 1)
            setSidebarWidth(Math.min(640, Math.max(200, event.clientX - left)));
    }

    const selected = scenarios.find(c => c.id === selectedId) ?? scenarios[0];

    return (
        <main className="page-column flex h-full">
            <aside
                style={{ width: sidebarWidth }}
                className="flex shrink-0 flex-col gap-1 overflow-y-auto py-6 pr-3"
            >
                <div className="mb-2 flex items-center">
                    <h1 className="text-lg font-medium">Evals</h1>
                    <Button
                        size="sm"
                        variant="outline"
                        className="ml-auto"
                        onClick={() => scenarios.forEach(c => run(c.id))}
                    >
                        Run all
                    </Button>
                </div>
                {scenarios.map((c, i) => {
                    const state = results[c.id];
                    return (
                        <div key={c.id} className="contents">
                            {c.group !== scenarios[i - 1]?.group && (
                                <h2 className="mt-3 px-2 text-xs text-muted-foreground first:mt-0">
                                    {c.group}
                                </h2>
                            )}
                            <button
                                onClick={() => setSelectedId(c.id)}
                                title={c.name}
                                className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${c.id === selected?.id ? "bg-muted" : ""}`}
                            >
                                {state === "running" ? (
                                    <Spinner className="shrink-0" />
                                ) : (
                                    <VerdictMark
                                        passed={
                                            state instanceof Error ? false : finished(state)?.passed
                                        }
                                    />
                                )}
                                <span className="truncate">{c.name}</span>
                            </button>
                        </div>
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
            {selected && (
                <ScenarioDetail
                    scenario={selected}
                    state={results[selected.id]}
                    onRun={() => run(selected.id)}
                />
            )}
        </main>
    );
}
