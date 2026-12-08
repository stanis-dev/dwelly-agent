import type { NextConfig } from "next";

import { apiUrl } from "./lib/api-url";

const untilNextIssue100267IsFixedNoReloadLoop = { experimental: { turbopackFileSystemCacheForDev: false } } satisfies NextConfig;

const config: NextConfig = {
    ...untilNextIssue100267IsFixedNoReloadLoop,
    redirects: () =>
        Promise.resolve([
            { source: "/turns", destination: "/events", permanent: true },
            ...["/escalations", "/review", "/api/escalations", "/api/review"].flatMap(source => {
                const destination = source.startsWith("/api/") ? "/api/events" : "/events";
                return [
                    { source, destination: destination + "?outcome=escalated", permanent: true },
                    { source: source + "/:session/:key", destination: destination + "/:session/:key", permanent: true },
                ];
            }),
        ]),
    rewrites: () => Promise.resolve([{ source: "/api/:path*", destination: `${apiUrl}/:path*` }]),
};

export default config;
