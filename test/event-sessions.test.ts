import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { openDb } from "../src/db/client.ts";
import { worldEvents } from "../src/db/schema.ts";
import { tenantEmail } from "./events.ts";
import { dashboard, itemPath, storyId } from "./dashboard-fixture.ts";

it("discovers live and story sessions and tells equal cursors apart by session", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dwelly-session-selection-"));
    await using api = await dashboard(dir);
    try {
        expect(await api.request("")).toEqual([]);
        const liveId = "a".repeat(64);
        mkdirSync(join(dir, "live"));
        for (const file of [join(dir, storyId + ".db"), join(dir, "live", liveId + ".db")]) {
            const db = openDb(file);
            db.insert(worldEvents)
                .values({ nextCursor: 2, status: "unsupported", event: { ...tenantEmail("Visiting", "A"), type: "calendar.notice" } })
                .run();
            db.$client.close();
        }
        expect(await api.request("?outcome=escalated")).toMatchObject([
            { nextCursor: 2, session: "story-" + storyId },
            { nextCursor: 2, session: "live-" + liveId },
        ]);
        expect(await api.request("/live-" + liveId + "/2")).toMatchObject({ session: "live-" + liveId, nextCursor: 2 });
        expect(await api.request(itemPath(2))).toMatchObject({ session: "story-" + storyId, nextCursor: 2 });
        await expect(api.request("/story-fake/2")).rejects.toThrow("404");
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
