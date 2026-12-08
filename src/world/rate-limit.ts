type Fetch = typeof globalThis.fetch;
type Wait = (seconds: number, refused: string) => Promise<unknown>;

const retries = 6;
const secondsWhenTheWorldNamesNone = 10;
const longestWaitSeconds = 60;

function waitSeconds(refusal: Response) {
    const named = refusal.headers.get("retry-after");
    const seconds = named === null ? Number.NaN : Number(named);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds, longestWaitSeconds) : secondsWhenTheWorldNamesNone;
}

// A 429 means the world dropped the request, so sending it again cannot write twice.
export function waitingOutRateLimit(fetch: Fetch, wait: Wait): Fetch {
    return (input, init) => {
        const refused = `${init?.method ?? "GET"} ${new URL(input instanceof Request ? input.url : input).pathname}`;
        const send = async (retriesLeft: number): Promise<Response> => {
            const answer = await fetch(input, init);
            if (answer.status !== 429 || retriesLeft === 0) {
                return answer;
            }
            await answer.body?.cancel();
            await wait(waitSeconds(answer), refused);
            return send(retriesLeft - 1);
        };
        return send(retries);
    };
}
