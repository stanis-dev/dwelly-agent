import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:3000";

const config: NextConfig = {
    // The browser calls /api/*; Next passes it on to the Express server, so no CORS.
    async rewrites() {
        return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
    },
};

export default config;
