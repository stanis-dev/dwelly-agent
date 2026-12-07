import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export type EventView = {
    type: string;
    channel: string;
    actor: { name: string; role: string } | null;
    text: string;
};

export function IncomingEvent({ event }: { event: EventView }) {
    const source = `incoming ${event.channel} · ${event.type}`;
    return (
        <Card size="sm">
            <CardHeader>
                <CardTitle>{event.actor?.name ?? event.type}</CardTitle>
                <CardDescription>{event.actor ? `${event.actor.role} · ${source}` : source}</CardDescription>
            </CardHeader>
            <CardContent>{event.text}</CardContent>
        </Card>
    );
}
