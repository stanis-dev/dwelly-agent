import { MailIcon } from "lucide-react";

export type EventView = {
    type: string;
    channel: string;
    actor: { name: string; role: string } | null;
    text: string;
};

export function IncomingEvent({ event }: { event: EventView }) {
    return (
        <div className="mt-3">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <MailIcon className="size-3.5" />
                Incoming {event.channel} · {event.type}
            </p>
            <div className="mt-1.5 rounded-lg border bg-muted/40 px-3 py-2">
                {event.actor && (
                    <p className="text-sm font-medium">
                        {event.actor.name} <span className="text-xs font-normal text-muted-foreground">{event.actor.role}</span>
                    </p>
                )}
                <p className="mt-1 text-sm">{event.text}</p>
            </div>
        </div>
    );
}
