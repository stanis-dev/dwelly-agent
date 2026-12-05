import { randomUUID } from "node:crypto";
import { Case, CaseCreate } from "./schemas.ts";

export type World = {
    createCase(body: CaseCreate): Promise<Case>;
};

export class WorldError extends Error {
    readonly status: number;
    readonly error: string;
    readonly hint?: string;
    constructor(status: number, error: string, hint?: string) {
        super(`world answered ${status} ${error}${hint ? `: ${hint}` : ""}`);
        this.status = status;
        this.error = error;
        this.hint = hint;
    }
}

export function httpWorld({ baseUrl, token, fetch = globalThis.fetch }: { baseUrl: string; token: string; fetch?: typeof globalThis.fetch }): World {
    async function send(method: string, path: string, body: unknown) {
        const res = await fetch(new URL(path, baseUrl), {
            method,
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            body: JSON.stringify(body),
        }).catch(error => {
            throw new WorldError(0, "unreachable", String(error));
        });
        const json: unknown = await res.json().catch(() => null);
        if (!res.ok) {
            const { error, hint } = (json ?? {}) as { error?: string; hint?: string };
            throw new WorldError(res.status, error ?? "unknown_error", hint);
        }
        return json;
    }
    return {
        createCase: async body => Case.parse(await send("POST", "/cases", CaseCreate.parse(body))),
    };
}

export function fakeWorld() {
    const cases: Case[] = [];
    const world: World = {
        createCase: async body => {
            const now = new Date().toISOString();
            const { title, urgency, description, property_id } = CaseCreate.parse(body);
            const created: Case = {
                id: randomUUID(),
                title,
                urgency,
                description: description ?? null,
                property_id: property_id ?? null,
                status: "open",
                created_at: now,
                updated_at: now,
            };
            cases.push(created);
            return created;
        },
    };
    return { ...world, cases };
}

export function worldFromEnv(env = process.env): World {
    if (!env.WORLD_TOKEN) return fakeWorld();
    return httpWorld({ baseUrl: env.WORLD_URL ?? "https://167.172.96.156.sslip.io", token: env.WORLD_TOKEN });
}
