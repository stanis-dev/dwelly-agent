import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { TurnSteps } from "@/components/turn-steps";
import { dayAndTime, type CaseHistory, type Turn } from "@/lib/api";

type Order = CaseHistory["workOrders"][number];

const orderLine = (order: Order) =>
    [
        order.contractorId,
        order.status,
        order.slot,
        order.costEstimateGbp === null ? null : `£${order.costEstimateGbp}`,
        order.landlordApproved ? "landlord approved" : null,
    ]
        .filter(Boolean)
        .join(" · ");

export const latestOrder = (held: CaseHistory) => {
    const order = held.workOrders.at(-1);
    return order ? orderLine(order) : null;
};

export const reporterName = (held: CaseHistory) => held.messages.find(message => message.actorId === held.reporterId && message.name)?.name ?? held.reporterId;

type Thread = { held: CaseHistory; session: string; turnId: string | null; turns: Turn[]; title: ReactNode };
type Message = CaseHistory["messages"][number];

function MessageItem({ message, session, thisTurn, recipient }: { message: Message; session: string; thisTurn: boolean; recipient: string | null }) {
    const incoming = message.from !== "manager";
    const who = incoming ? `${message.name ?? message.actorId} · ${message.from}` : `Desk to ${recipient ?? message.actorId}`;
    const line = `${who} · ${dayAndTime(message.sentAt)}`;
    return (
        <li className={cn("rounded-md border px-3 py-2 text-sm", thisTurn && "border-foreground/30 bg-muted")}>
            <p className="text-xs text-muted-foreground tabular-nums">
                {thisTurn || message.cursor === null ? (
                    line
                ) : (
                    <Link href={`/events/${session}/${message.cursor}`} className="underline-offset-4 hover:underline">
                        {line}
                    </Link>
                )}
                {thisTurn && " · this turn"}
            </p>
            {thisTurn && incoming ? (
                <p className="text-muted-foreground">The event above.</p>
            ) : (
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.body}</p>
            )}
        </li>
    );
}

function threadWithSteps(messages: Message[], turns: Turn[]) {
    const placed = new Set<string>();
    const stepsOf = (turn: Turn | undefined, due: boolean) => {
        if (!turn || !due || placed.has(turn.id)) {
            return [];
        }
        placed.add(turn.id);
        return [{ turn }];
    };
    return messages.flatMap((message, i) => {
        const turn = turns.find(done => done.id === message.turnId);
        const lastOfTurn = messages[i + 1]?.turnId !== message.turnId;
        return [...stepsOf(turn, message.from === "manager"), { message }, ...stepsOf(turn, lastOfTurn)];
    });
}

export function CaseThread({ held, session, turnId, turns, title }: Thread) {
    const names = new Map(held.messages.flatMap(message => (message.from !== "manager" && message.actorId && message.name ? [[message.actorId, message.name]] : [])));
    return (
        <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
                {title}
                {held.urgency && <Badge variant="outline">{held.urgency}</Badge>}
                <Badge variant="secondary">{held.status}</Badge>
            </div>
            {held.rationale && <p className="text-sm text-muted-foreground">{held.rationale}</p>}
            {held.workOrders.map(order => (
                <p key={order.id} className="text-sm tabular-nums">
                    Work order: {orderLine(order)}
                </p>
            ))}
            <ol className="flex flex-col gap-2">
                {threadWithSteps(held.messages, turns).map(item =>
                    "turn" in item ? (
                        <li key={`steps-${item.turn.id}`} className="ml-1 border-l-2 py-1 pl-4">
                            <TurnSteps turn={item.turn} />
                        </li>
                    ) : (
                        <MessageItem
                            key={item.message.id}
                            message={item.message}
                            session={session}
                            thisTurn={item.message.turnId === turnId}
                            recipient={names.get(item.message.actorId ?? "") ?? null}
                        />
                    )
                )}
            </ol>
        </section>
    );
}
