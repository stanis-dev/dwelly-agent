import { expect, test } from "vitest";
import { sharedFlight } from "../src/harness/shared-flight.ts";

test("callers that arrive while the work runs share one run; a later caller starts a new one", async () => {
    let runs = 0;
    const session = sharedFlight(async () => {
        runs++;
        await new Promise(resolve => setTimeout(resolve, 5));
        return `session ${runs}`;
    });

    expect(await Promise.all([session(), session(), session()])).toEqual(["session 1", "session 1", "session 1"]);
    expect(await session()).toBe("session 2");
});

test("a failed run reaches every waiting caller, and the next caller tries again", async () => {
    let runs = 0;
    const session = sharedFlight(() => {
        runs++;
        return runs === 1 ? Promise.reject(new Error("token request failed")) : Promise.resolve("session");
    });

    const [first, second] = await Promise.allSettled([session(), session()]);
    expect([first.status, second.status]).toEqual(["rejected", "rejected"]);
    expect(await session()).toBe("session");
});
