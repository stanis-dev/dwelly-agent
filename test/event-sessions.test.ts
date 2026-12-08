import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { worldEvents } from "../src/db/schema.ts";
import { tenantEmail } from "./events.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";

it("discovers live and story sessions and identifies equal cursors by source", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-session-selection-"));
    await using api = await dashboard(dir);
    try {
        expect(await api.request("?outcome=escalated", "GET")).toEqual({ items: [], unavailable: [] });
        const liveId = "a".repeat(64);
        const storyFile = join(dir, storyId + ".db");
        mkdirSync(join(dir, "live"));
        for (const file of [storyFile, join(dir, "live", liveId + ".db")]) {
            const db = openDb(file);
            db.insert(worldEvents)
                .values({ nextCursor: 2, status: "unsupported", event: { ...tenantEmail("Visiting", "A"), type: "calendar.notice" } })
                .run();
            db.$client.close();
        }
        symlinkSync(storyFile, join(dir, "8f5fb510-4397-4639-aeda-0239027b0126.db"));
        expect(await api.request("?outcome=escalated", "GET")).toMatchObject({
            items: [
                { nextCursor: 2, session: "live-" + liveId },
                { nextCursor: 2, session: "story-" + storyId },
            ],
            unavailable: [],
        });
        expect(await api.request("/live-" + liveId + "/2", "GET")).toMatchObject({ session: "live-" + liveId, nextCursor: 2 });
        expect(await api.request(itemPath(2), "GET")).toMatchObject({ session: "story-" + storyId, nextCursor: 2 });
        await expect(api.request("/story-fake/2", "GET")).rejects.toThrow("404");
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
