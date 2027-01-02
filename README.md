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
vp run dev                      # client :5190 · API :4100 · worker
```

Then open http://localhost:5190 and create an account. Everyone sees only their own checks.

Checks can't call localhost or private networks unless `ALLOW_PRIVATE_ADDRESSES=true` is set, as in `.env.example`.
That is only for local development: on a public server, anyone could use it to read your internal services.

## Deploy

`docker-compose.yml` runs Curlprit on [Dokploy](https://dokploy.com): the web app, the worker, and the migrations
before both.

1. Create a **Postgres** database in Dokploy, and turn on its backups.
2. Create a **Docker Compose** service from this repository, with the path `./docker-compose.yml`.
3. Set its environment:
   - `DATABASE_URL`: the database's internal connection URL
   - `BETTER_AUTH_SECRET`: from `openssl rand -base64 32`
   - `WEB_ORIGIN`: `https://` and your domain, without a slash at the end
4. Deploy. `migrate` should exit with 0, and `web` should become healthy.
5. Add your domain to the `web` service, port 4100.

## Uptime and response times

A check's page shows its uptime over 24 hours, 7 days or 30 days: the share of its runs that passed. Runs that
Curlprit itself couldn't finish don't count. It also shows the p50, p95 and p99 response times of the runs that passed.

## Incidents and evidence

A check opens an incident when 2 of its last 3 runs fail. Curlprit then compares the failure with the last
5 passing runs and looks at your other checks. The incident page shows what it found: changed fields, headers
and response times, a recent edit of the check, and whether other checks fail too. To compare them, every run
keeps the first 16 KB of its response body.

**Ask your AI** opens Cursor or Claude with the evidence as a prompt, or copies it for any other AI. Response bodies are
left out. An AI that can see your code can also look for the change that caused the failure.

## Slack alerts

On the **Notifications** page, add a Slack
[incoming webhook URL](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks). **Send test** checks
that it works. Curlprit then tells that channel when a check starts failing and when it recovers. Messages leave out
query strings, headers, response bodies and the values of JSON assertions.

## Commands

| Command               | What it does                                          |
| --------------------- | ----------------------------------------------------- |
| `vp check`            | Format check, lint (oxlint, type-aware) and typecheck |
| `vp fmt`              | Format with oxfmt                                     |
| `vp test run`         | Run tests; needs Postgres running                     |
| `bun run db:generate` | Generate a Drizzle migration after schema changes     |

## Layout

| Path                     | Contents                                                            |
| ------------------------ | ------------------------------------------------------------------- |
| `apps/client`            | React + shadcn/ui + Tailwind v4, built with Vite+                   |
| `apps/server`            | Hono API on Bun, Better Auth                                        |
| `apps/worker`            | pg-boss job consumers (scheduler, runner, incidents, investigator…) |
| `packages/db`            | Drizzle schema, migrations and client                               |
| `packages/log`           | Structured JSON logging                                             |
| `packages/notifications` | Sends messages to Slack, for the server and the worker              |
| `adr/`                   | Architecture decision records                                       |
