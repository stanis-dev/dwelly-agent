import { randomUUID } from "node:crypto";
import { httpWorld } from "../world/client.ts";
import { CaseCreate, type Case } from "../world/schemas.ts";

const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const fakeWorldApi: typeof fetch = async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const route = `${init?.method} ${pathname}`;
    if (route === "POST /cases") {
        const { title, urgency, description, property_id } = CaseCreate.parse(JSON.parse(String(init?.body)));
        const now = new Date().toISOString();
        const opened: Case = {
            id: randomUUID(),
            title,
            urgency,
            description: description ?? null,
            property_id: property_id ?? null,
            status: "open",
            created_at: now,
            updated_at: now,
        };
        return answer(201, opened);
    }
    return answer(404, { error: "not_found", hint: `The fake world API has no ${route}.` });
};

export const evalWorld = (fetch: typeof globalThis.fetch) => httpWorld({ baseUrl: "https://world.eval", token: "eval", fetch });
