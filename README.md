# Curlprit

API monitoring that tells you **why** an API broke, not just that it did.

Synthetic multi-step checks, noise-free alerting, and an evidence-first AI agent that
investigates failures and links every conclusion to the data behind it.

> 🚧 In development.

## Run locally

Needs [Bun](https://bun.com) 1.4+ and a local Postgres.

```bash
bun install
cp .env.example .env            # then set the secrets
createdb curlprit               # then set DATABASE_URL in .env
bun run db:migrate
bun run seed:owner              # creates the Owner from OWNER_EMAIL / OWNER_PASSWORD
vp run dev                      # client :5190 · API :4100 · worker
```

| Command               | What it does                                          |
| --------------------- | ----------------------------------------------------- |
| `vp check`            | Format check, lint (oxlint, type-aware) and typecheck |
| `vp fmt`              | Format with oxfmt                                     |
| `vp test run`         | Run tests; needs Postgres running                     |
| `bun run db:generate` | Generate a Drizzle migration after schema changes     |

## Slack alerts

Optional. Curlprit posts when an incident opens, and replies in the thread when it recovers.

Open **Settings → Integrations** and follow the steps there: create the Slack app from the link, paste its
bot token and pick a channel. The token is stored encrypted with `SECRETS_KEY`.

## Layout

| Path             | Contents                                                            |
| ---------------- | ------------------------------------------------------------------- |
| `apps/client`    | React + shadcn/ui + Tailwind v4, built with Vite+                   |
| `apps/server`    | Hono API on Bun, Better Auth                                        |
| `apps/worker`    | pg-boss job consumers (scheduler, runner, incidents, investigator…) |
| `packages/db`    | Drizzle schema, migrations and client                               |
| `packages/log`   | Structured JSON logging                                             |
| `packages/slack` | Calls to Slack's API                                                |
| `adr/`           | Architecture decision records                                       |
