import Link from "next/link";
import { api, clock, tokens, type Run } from "@/lib/api";

export const dynamic = "force-dynamic";

export default async function Runs() {
    const runs = (await api<Run[]>("/runs")) ?? [];

    return (
        <main className="mx-auto max-w-5xl p-4">
            <h1 className="mb-4 text-lg font-medium">Runs</h1>
            {runs.length === 0 && <p className="text-sm text-muted-foreground">No runs yet. Send a chat message.</p>}
            <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                    <tr className="*:py-2 *:pr-4 *:font-normal">
                        <th>Started</th>
                        <th>Tokens</th>
                        <th>Model</th>
                        <th>Prompt</th>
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
                            <td>{tokens(run.inputTokens, run.outputTokens)}</td>
                            <td className="font-mono text-xs">{run.model}</td>
                            <td className="font-mono text-xs">{run.promptVersion}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </main>
    );
}
