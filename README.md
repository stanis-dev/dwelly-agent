# dwelly-agent

Node 24 runs the `.ts` files directly. No build step, no Docker.

```sh
pnpm install
cp .env.example .env
pnpm dev          # http://localhost:3000/health
pnpm test
pnpm typecheck
```

SQLite lives in `data/agent.db`. Delete the file to start fresh.
