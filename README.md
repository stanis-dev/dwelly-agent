# dwelly-agent

Two apps in one pnpm workspace:

- `src/`: Express API on :3000. Node 24 runs the `.ts` files directly, no build step. SQLite in `data/agent.db`.
- `web/`: Next.js UI on :3002. It passes `/api/*` on to the API, so the browser never calls :3000 itself.

```sh
pnpm install
cp .env.example .env
pnpm dev          # API and UI together; open http://localhost:3002
pnpm dev:api      # API only, http://localhost:3000/health
pnpm dev:web      # UI only
pnpm test
pnpm typecheck    # API and UI
pnpm db:generate  # after editing src/db/schema.ts; the API applies new migrations when it starts
```

Delete `data/agent.db` to start the database fresh.

The model runs on the ChatGPT login that `codex login` saved in `~/.codex/auth.json` (see `src/harness/model.ts`).

Every chat is a session and every reply in it a turn, with each guard verdict, model call and tool call as a step: open http://localhost:3002/sessions, or the "trace" link under a reply.
