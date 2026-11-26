# dwelly-agent

Two apps in one pnpm workspace:

- `src/`: Express API on :3000. Node 24 runs the `.ts` files directly, no build step. SQLite in `data/agent.db`.
- `web/`: Next.js UI on :3002. It passes `/api/*` on to the API, so the browser never calls :3000 itself.

```sh
pnpm install
cp .env.example .env
pnpm dev          # API, http://localhost:3000/health
pnpm dev:web      # UI,  http://localhost:3002
pnpm test
pnpm typecheck    # API and UI
```

Delete `data/agent.db` to start the database fresh.
