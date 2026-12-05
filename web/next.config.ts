import type { NextConfig } from "next";

import { apiUrl } from "./lib/api";

const unbufferedChatStream = { compress: false } satisfies NextConfig;

const untilNextIssue100267IsFixedNoReloadLoop = { experimental: { turbopackFileSystemCacheForDev: false } } satisfies NextConfig;

const config: NextConfig = {
    ...unbufferedChatStream,
    ...untilNextIssue100267IsFixedNoReloadLoop,
    async rewrites() {
        return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
    },
};

export default config;
