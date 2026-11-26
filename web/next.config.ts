import type { NextConfig } from "next";

import { apiUrl } from "./lib/api";

const config: NextConfig = {
    // Gzip holds the proxied chat stream until it ends, so the reply would land all at once.
    compress: false,
    // The browser calls /api/*; Next passes it on to the Express server, so no CORS.
    async rewrites() {
        return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
    },
};

export default config;
