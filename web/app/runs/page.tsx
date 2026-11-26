import Link from "next/link";
import { api, clock, outcomeColour, runMs, tokens, type Run } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function Runs() {
    const runs = (await api<(Run & { steps: number })[]>("/runs")) ?? [];

    return (
        <main className="mx-auto max-w-5xl p-4">
            <h1 className="mb-4 text-lg font-medium">Runs</h1>
            {runs.length === 0 && <p className="text-sm text-muted-foreground">No runs yet. Send a chat message.</p>}
            <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                    <tr className="*:py-2 *:pr-4 *:font-normal">
                        <th>Started</th>
                        <th>Outcome</th>
                        <th>Steps</th>
                        <th>Time</th>
                        <th>Tokens</th>
                        <th>Model</th>
                        <th>Prompt</th>
                        <th>Chat</th>
                    </tr>
                </thead>
                <tbody>
                    {runs.map(run => (
                        <tr key={run.id} className="border-t *:py-2 *:pr-4">
                            <td>
                                <Link href={`/runs/${run.id}`} className="underline">
                                    {clock(run.startedAt)}
                                </Link>
                            </td>
                            <td className={run.outcome ? outcomeColour[run.outcome] : ""}>{run.outcome ?? "running"}</td>
                            <td>{run.steps}</td>
                            <td>{runMs(run) == null ? "" : `${runMs(run)} ms`}</td>
                            <td>{tokens(run.inputTokens, run.outputTokens)}</td>
                            <td className="font-mono text-xs">{run.model}</td>
                            <td className="font-mono text-xs">{run.promptVersion}</td>
                            <td className="font-mono text-xs">{run.chatId.slice(0, 8)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </main>
    );
}
