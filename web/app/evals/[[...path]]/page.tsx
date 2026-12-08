"use client";

import {
    CheckIcon,
    ChevronRightIcon,
    ChevronsDownUpIcon,
    ChevronsUpDownIcon,
    CircleAlertIcon,
    CircleIcon,
    CodeIcon,
    DatabaseIcon,
    PlayIcon,
    ScaleIcon,
    WrenchIcon,
    XIcon,
} from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { IncomingEvent } from "@/components/incoming-event";
import { TurnSteps } from "@/components/turn-steps";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
    dollarsToThreeDigits,
    EvalResult,
    Scenarios,
    type Expectation,
    type FieldVerdict,
    type Scenario,
    type StateCheck,
    type ToolCheck,
    type Verdict,
} from "@/lib/api";
import { lanes } from "@/lib/lanes";

type Run = EvalResult | "running" | Error;

const finished = (run: Run | undefined) => (run && run !== "running" && !(run instanceof Error) ? run : undefined);

const hasPassed = (run: Run) => finished(run)?.passed === true;

const runCounts = [1, 5, 10];

const inLane = lanes(10);

function VerdictMark({ passed }: { passed: boolean | undefined }) {
    if (passed === undefined) {
        return <CircleIcon className="size-4 shrink-0 text-muted-foreground/50" />;
    }
    return passed ? <CheckIcon className="size-4 shrink-0 text-success" /> : <XIcon className="size-4 shrink-0 text-destructive" />;
}

const ring = { cx: 8, cy: 8, r: 6, fill: "none", strokeWidth: 3 };

function ReplaysRing({ runs }: { runs: Run[] }) {
    const passes = runs.filter(hasPassed).length;
    const fails = runs.filter(run => run !== "running" && !hasPassed(run)).length;
    const label = `${passes} of ${runs.length} passed`;
    return (
        <svg viewBox="0 0 16 16" role="img" aria-label={label} className="size-4 shrink-0 -rotate-90">
            <title>{label}</title>
            <circle {...ring} className="stroke-muted-foreground/30" />
            <circle {...ring} pathLength={runs.length} strokeDasharray={`${passes} ${runs.length}`} className="stroke-success" />
            <circle {...ring} pathLength={runs.length} strokeDasharray={`${fails} ${runs.length}`} strokeDashoffset={-passes} className="stroke-destructive" />
        </svg>
    );
}

function RunMark({ run }: { run: Run | undefined }) {
    if (run === "running") {
        return <Spinner />;
    }
    return <VerdictMark passed={run && hasPassed(run)} />;
}

function RunsMark({ runs }: { runs: Run[] }) {
    return runs.length > 1 ? <ReplaysRing runs={runs} /> : <RunMark run={runs.at(0)} />;
}

const isJudged = (value: unknown): value is { $judge: string } => typeof value === "object" && value !== null && "$judge" in value;

function Value({ value }: { value: unknown }) {
    if (isJudged(value)) {
        return (
            <span className="font-sans text-model">
                <ScaleIcon className="mr-1 inline size-3 align-[-1px]" />
                {value.$judge}
            </span>
        );
    }
    return <span className="text-literal">{JSON.stringify(value)}</span>;
}

function FieldMark({ passed }: { passed: boolean | undefined }) {
    return (
        <span className="flex h-5 w-4 items-center">
            {passed === true && <CheckIcon className="size-3 text-success" />}
            {passed === false && <XIcon className="size-3 text-destructive" />}
        </span>
    );
}

function FieldName({ name, verdict, marked }: { name: string; verdict: FieldVerdict | undefined; marked: boolean }) {
    const passed = marked ? verdict?.passed : undefined;
    const label = <span className={cn(verdict?.passed === false && "underline decoration-destructive decoration-wavy underline-offset-2")}>{name}</span>;
    if (!verdict?.reason) {
        return (
            <span className="flex shrink-0">
                <FieldMark passed={passed} />
                {label}
            </span>
        );
    }
    return (
        <Tooltip>
            <TooltipTrigger className="flex shrink-0 cursor-help">
                <FieldMark passed={passed} />
                {label}
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" className="max-w-sm font-sans">
                {verdict.reason}
            </TooltipContent>
        </Tooltip>
    );
}

function Pairs({ of, verdicts }: { of: Record<string, unknown>; verdicts: FieldVerdict[] }) {
    const entries = Object.entries(of);
    return entries.map(([key, value], i) => {
        const verdict = verdicts.find(v => v.key === key);
        return (
            <div key={key} className="flex">
                <FieldName name={key} verdict={verdict} marked />
                <span className="text-muted-foreground whitespace-pre">: </span>
                <div className="min-w-0">
                    <Value value={value} />
                    {i < entries.length - 1 && <span className="text-muted-foreground">,</span>}
                    {verdict && !verdict.passed && !verdict.reason && (
                        <div className="text-destructive">got {verdict.got == null ? "nothing" : JSON.stringify(verdict.got)}</div>
                    )}
                </div>
            </div>
        );
    });
}

const callsLabel = (calls: ToolCheck["calls"]) => ({ some: "", only: "every call", never: "never" })[calls];

function ExpectedCall({ check, fields }: { check: ToolCheck; fields: FieldVerdict[] }) {
    const hasParams = Object.keys(check.params).length > 0;
    const hasReturns = Object.keys(check.returns).length > 0;
    const arrow = hasReturns && <span className="text-muted-foreground"> → {"{"}</span>;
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
                        <Pairs of={check.params} verdicts={fields.filter(f => f.side === "params")} />
                        <div>
                            <span className="text-muted-foreground">)</span>
                            {arrow}
                        </div>
                    </>
                )}
                {hasReturns && (
                    <>
                        <Pairs of={check.returns} verdicts={fields.filter(f => f.side === "returns")} />
                        <div className="text-muted-foreground">{"}"}</div>
                    </>
                )}
            </code>
            {callsLabel(check.calls) && <span className="text-xs leading-6 text-muted-foreground">{callsLabel(check.calls)}</span>}
        </span>
    );
}

const isNested = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) && !isJudged(value);

function YamlValue({ value }: { value: unknown }) {
    if (isJudged(value)) {
        return <Value value={value} />;
    }
    return <span className="text-literal">{typeof value === "string" ? value : JSON.stringify(value)}</span>;
}

function YamlFields({ of, path, verdicts }: { of: Record<string, unknown>; path: string[]; verdicts: FieldVerdict[] }) {
    return Object.entries(of).map(([key, value]) => {
        const here = [...path, key];
        if (isNested(value)) {
            const inside = verdicts.filter(v => v.key.startsWith(`${here.join(".")}.`));
            return (
                <div key={key}>
                    <div className="flex">
                        <FieldMark passed={inside.length ? inside.every(v => v.passed) : undefined} />
                        {key}
                        <span className="text-muted-foreground">:</span>
                    </div>
                    <div className="pl-[2ch]">
                        <YamlFields of={value} path={here} verdicts={verdicts} />
                    </div>
                </div>
            );
        }
        const verdict = verdicts.find(v => v.key === here.join("."));
        return (
            <div key={key} className="flex">
                <FieldName name={key} verdict={verdict} marked={path.length === 0} />
                <span className="text-muted-foreground whitespace-pre">: </span>
                <div className="min-w-0">
                    <YamlValue value={value} />
                    {verdict && !verdict.passed && !verdict.reason && (
                        <div className="text-destructive">got {verdict.got == null ? "nothing" : <YamlValue value={verdict.got} />}</div>
                    )}
                </div>
            </div>
        );
    });
}

function ExpectedState({ check, fields }: { check: StateCheck; fields: FieldVerdict[] }) {
    const listed = check.cases.length > 1;
    return (
        <code className="block rounded bg-muted px-2 py-1 font-mono text-xs leading-5">
            {check.cases.length === 0 && <span className="font-medium">no cases</span>}
            {check.cases.map((wanted, row) => (
                <div key={row} className="flex">
                    {listed && <span className="text-muted-foreground whitespace-pre">- </span>}
                    <div className="min-w-0">
                        <YamlFields of={wanted} path={[]} verdicts={fields.filter(f => f.side === "case" && f.row === row)} />
                    </div>
                </div>
            ))}
        </code>
    );
}

function Expected({ expectation, fields }: { expectation: Expectation; fields: FieldVerdict[] }) {
    if (expectation.kind === "state") {
        return <ExpectedState check={expectation} fields={fields} />;
    }
    if (expectation.kind === "tool") {
        return <ExpectedCall check={expectation} fields={fields} />;
    }
    return <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{expectation.name}</code>;
}

const headings = {
    state: { Icon: DatabaseIcon, label: "State expectations" },
    tool: { Icon: WrenchIcon, label: "Tool expectations" },
    code: { Icon: CodeIcon, label: "Code checks" },
};

function Expectations({ kind, expectations, verdicts }: { kind: Expectation["kind"]; expectations: Expectation[]; verdicts: Verdict[] }) {
    const ofKind = expectations.filter(e => e.kind === kind);
    if (!ofKind.length) {
        return null;
    }
    const { Icon, label } = headings[kind];
    return (
        <div className="flex flex-col gap-1.5">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon className="size-3.5" />
                {label}
            </p>
            <ul className="flex flex-col gap-1.5">
                {ofKind.map(e => {
                    const verdict = verdicts.find(v => v.name === e.name);
                    return (
                        <li key={e.name} className="flex items-start gap-2">
                            <span className="flex h-5 items-center">
                                <VerdictMark passed={verdict?.passed} />
                            </span>
                            <div className="min-w-0">
                                <Expected expectation={e} fields={verdict ? verdict.fields : []} />
                                {verdict?.reason && <p className="mt-1 text-xs text-destructive">{verdict.reason}</p>}
                            </div>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

type ScenarioDetailProps = { scenario: Scenario; runs: Run[]; replay: number | undefined; onPick: (replay: number) => void; onRun: () => void };

function ScenarioDetail({ scenario, runs, replay, onPick, onRun }: ScenarioDetailProps) {
    const firstFailed = runs.findIndex(run => run !== "running" && !hasPassed(run));
    const shownIndex = replay !== undefined && replay <= runs.length ? replay - 1 : Math.max(firstFailed, 0);
    const shown = runs.at(shownIndex);
    const done = finished(shown);
    const running = runs.includes("running");
    const passes = runs.filter(hasPassed).length;
    const allPassed = passes === runs.length;
    return (
        <section className="flex flex-col gap-4">
            {scenario.case && <p className="-mb-3 text-xs text-muted-foreground">{scenario.case.name}</p>}
            <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium">{scenario.name}</h2>
                {runs.length === 1 && !running && <Badge variant={allPassed ? "success" : "destructive"}>{allPassed ? "passed" : "failed"}</Badge>}
                {runs.length > 1 && !running && (
                    <Badge variant={allPassed ? "success" : "destructive"}>
                        {passes}/{runs.length} passed
                    </Badge>
                )}
                <Button size="sm" variant="outline" className="ml-auto" disabled={running} onClick={onRun}>
                    {running && <Spinner data-icon="inline-start" />}
                    Run
                </Button>
            </div>
            {runs.length > 1 && (
                <div className="flex flex-wrap gap-1">
                    {runs.map((run, i) => (
                        <Button key={i} size="xs" variant={i === shownIndex ? "secondary" : "ghost"} onClick={() => onPick(i + 1)}>
                            {i + 1}
                            <RunMark run={run} />
                        </Button>
                    ))}
                </div>
            )}
            <IncomingEvent event={scenario.event} />

            <Expectations kind="state" expectations={scenario.expectations} verdicts={done ? done.verdicts : []} />
            <Expectations kind="tool" expectations={scenario.expectations} verdicts={done ? done.verdicts : []} />
            <Expectations kind="code" expectations={scenario.expectations} verdicts={done ? done.verdicts : []} />

            {shown instanceof Error && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertTitle>Run failed</AlertTitle>
                    <AlertDescription>{shown.message}</AlertDescription>
                </Alert>
            )}

            {done && (
                <>
                    <Separator />
                    <TurnSteps turn={done.turn} />
                </>
            )}
        </section>
    );
}

const turnPassed = (runs: Run[]) => runs.length > 0 && runs.every(hasPassed);
const turnFailed = (runs: Run[]) => runs.some(run => run !== "running" && !hasPassed(run));

const caseTones = {
    failed: { row: "bg-destructive/10", count: "text-destructive" },
    passed: { row: "bg-success/10", count: "text-success" },
    unsettled: { row: "", count: "text-muted-foreground" },
};

function caseTone(turnRuns: Run[][]) {
    if (turnRuns.some(turnFailed)) {
        return caseTones.failed;
    }
    return turnRuns.every(turnPassed) ? caseTones.passed : caseTones.unsettled;
}

type EvalCaseProps = { name: string; turnRuns: Run[][]; open: boolean; onOpenChange: (open: boolean) => void; onRun: () => void; children: ReactNode };

function EvalCase({ name, turnRuns, open, onOpenChange, onRun, children }: EvalCaseProps) {
    const running = turnRuns.some(runs => runs.includes("running"));
    const tone = caseTone(turnRuns);
    return (
        <Collapsible open={open} onOpenChange={onOpenChange} className="flex flex-col gap-0.5">
            <div className={cn("flex items-center rounded-md", tone.row)}>
                <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-1 py-0.5 pl-1 text-left text-sm" title={name}>
                    <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {turnRuns.some(runs => runs.length > 0) && (
                        <span className={cn("text-xs tabular-nums", tone.count)}>
                            {turnRuns.filter(turnPassed).length}/{turnRuns.length}
                        </span>
                    )}
                </CollapsibleTrigger>
                <Button size="icon-xs" variant="ghost" aria-label={`Run ${name}`} disabled={running} onClick={onRun}>
                    {running ? <Spinner /> : <PlayIcon />}
                </Button>
            </div>
            <CollapsibleContent className="ml-2.5 border-l pl-1">
                <TabsList variant="line" className="w-full">
                    {children}
                </TabsList>
            </CollapsibleContent>
        </Collapsible>
    );
}

async function runOnce(id: string): Promise<Run> {
    try {
        const res = await fetch(`/api/evals/${id}/run`, { method: "POST" });
        if (!res.ok) {
            throw new Error(`run answered ${res.status}`);
        }
        return EvalResult.parse(await res.json());
    } catch (error) {
        return error instanceof Error ? error : new Error(String(error));
    }
}

function openedIn(pathname: string) {
    const [id, replay] = pathname.split("/").slice(2).map(decodeURIComponent);
    return { id, replay: replay ? Number(replay) : undefined };
}

const openEval = (id: string, replay?: number) => window.history.pushState(null, "", `/evals/${encodeURIComponent(id)}${replay ? `/${replay}` : ""}`);

export default function Evals() {
    const opened = openedIn(usePathname());
    const [scenarios, setScenarios] = useState<Scenario[]>([]);
    const [results, setResults] = useState<Record<string, Run[]>>({});
    const [times, setTimes] = useState(1);
    const [fullRunCost, setFullRunCost] = useState<number>();
    const [folded, setFolded] = useState<string[]>([]);

    useEffect(() => {
        async function loadScenarios() {
            const res = await fetch("/api/evals");
            const loaded = Scenarios.parse(await res.json());
            setScenarios(loaded);
            setResults(Object.fromEntries(loaded.map(c => [c.id, c.lastResult ? [c.lastResult] : []])));
        }
        void loadScenarios();
    }, []);

    function run(id: string) {
        if (opened.id === id && opened.replay) {
            window.history.replaceState(null, "", `/evals/${encodeURIComponent(id)}`);
        }
        setResults(r => ({ ...r, [id]: Array.from({ length: times }, (): Run => "running") }));
        return Array.from({ length: times }, async (_, i) => {
            const result = await inLane(() => runOnce(id));
            setResults(r => ({ ...r, [id]: r[id].with(i, result) }));
            return result;
        });
    }

    function runAll() {
        setFullRunCost(0);
        for (const scenario of scenarios) {
            for (const result of run(scenario.id)) {
                void result.then(r => setFullRunCost(sum => (sum ?? 0) + (finished(r)?.cost ?? 0)));
            }
        }
    }

    const isRunning = (scenario: Scenario) => (results[scenario.id] ?? []).includes("running");
    const anyRunning = scenarios.some(isRunning);
    const turnTab = (c: Scenario) => (
        <TabsTrigger key={c.id} value={c.id} title={c.name}>
            <RunsMark runs={results[c.id] ?? []} />
            <span className="min-w-0 truncate">{c.name}</span>
        </TabsTrigger>
    );
    const selected = scenarios.find(c => c.id === opened.id) ?? scenarios.at(0);
    const caseIds = [...new Set(scenarios.flatMap(c => (c.case ? [c.case.id] : [])))];
    const allFolded = caseIds.length > 0 && caseIds.every(id => folded.includes(id));
    const foldAllLabel = allFolded ? "Unfold all cases" : "Fold all cases";

    return (
        <main className="page-column h-full">
            <Tabs orientation="vertical" value={selected?.id ?? ""} onValueChange={id => openEval(id)} className="h-full gap-0">
                <ResizablePanelGroup>
                    <ResizablePanel defaultSize={280} minSize={200} maxSize={640}>
                        <aside className="flex h-full flex-col gap-3 overflow-y-auto py-6 pr-3">
                            <div className="flex items-center gap-2">
                                <h1 className="text-lg font-medium">Evals</h1>
                                <Select value={String(times)} onValueChange={count => setTimes(Number(count))}>
                                    <SelectTrigger size="sm" aria-label="Runs per scenario">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="min-w-20">
                                        {runCounts.map(count => (
                                            <SelectItem key={count} value={String(count)}>
                                                ×{count}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button
                                    size="icon-sm"
                                    variant="ghost"
                                    aria-label={foldAllLabel}
                                    title={foldAllLabel}
                                    onClick={() => setFolded(allFolded ? [] : caseIds)}
                                >
                                    {allFolded ? <ChevronsUpDownIcon /> : <ChevronsDownUpIcon />}
                                </Button>
                                <div className="ml-auto flex items-center gap-2">
                                    {fullRunCost !== undefined && (
                                        <span className="text-xs text-muted-foreground tabular-nums">{dollarsToThreeDigits(fullRunCost)}</span>
                                    )}
                                    <Button size="sm" variant="outline" disabled={anyRunning} onClick={runAll}>
                                        Run all
                                    </Button>
                                </div>
                            </div>
                            {[...Map.groupBy(scenarios, c => c.group)].map(([group, inGroup]) => (
                                <div key={group} className="flex flex-col gap-1">
                                    <h2 className="px-1.5 text-xs text-muted-foreground">{group}</h2>
                                    {[...Map.groupBy(inGroup, c => c.case?.id)].map(([caseId, turns]) => {
                                        const evalCase = turns.at(0)?.case;
                                        if (!evalCase) {
                                            return (
                                                <TabsList key="no-case" variant="line" className="w-full">
                                                    {turns.map(turnTab)}
                                                </TabsList>
                                            );
                                        }
                                        return (
                                            <EvalCase
                                                key={caseId}
                                                name={evalCase.name}
                                                turnRuns={turns.map(c => results[c.id] ?? [])}
                                                open={!folded.includes(evalCase.id)}
                                                onOpenChange={open => setFolded(f => (open ? f.filter(id => id !== evalCase.id) : [...f, evalCase.id]))}
                                                onRun={() => turns.forEach(c => run(c.id))}
                                            >
                                                {turns.map(turnTab)}
                                            </EvalCase>
                                        );
                                    })}
                                </div>
                            ))}
                            <Link href="/evals/runs" className="px-1.5 text-xs text-muted-foreground underline-offset-4 hover:underline">
                                Run history
                            </Link>
                        </aside>
                    </ResizablePanel>
                    <ResizableHandle />
                    <ResizablePanel>
                        {selected && (
                            <TabsContent value={selected.id} className="h-full overflow-y-auto py-6 pl-6">
                                <ScenarioDetail
                                    scenario={selected}
                                    runs={results[selected.id] ?? []}
                                    replay={selected.id === opened.id ? opened.replay : undefined}
                                    onPick={replay => openEval(selected.id, replay)}
                                    onRun={() => run(selected.id)}
                                />
                            </TabsContent>
                        )}
                    </ResizablePanel>
                </ResizablePanelGroup>
            </Tabs>
        </main>
    );
}
