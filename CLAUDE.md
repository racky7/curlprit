# Curlprit

API monitoring with evidence-first AI failure investigation.

Planning docs live in `docs/`, which is **local only (gitignored)**: never link to them from
committed files. Full plan: `docs/PLAN.md`. v1 requirements: `docs/REQUIREMENTS.md`. Architecture: `docs/ARCHITECTURE.md`. **Current build plan (one-week v1.0 cut): `docs/WEEK1_PLAN.md`.**

## Stack

Bun workspaces + Vite+ (`vp`: dev, check, test; oxlint + oxfmt). React + shadcn/ui (Base UI, `base-vega`) + Tailwind v4 +
TanStack Router (file-based, `src/routes`) + TanStack Query (`src/queries`) + TanStack Form with Zod (`src/components/form`) (`apps/client`; see `adr/0001`, `adr/0002`), Hono on Bun (`apps/server`), Better Auth (email/password, anyone can sign up),
Postgres + Drizzle (`packages/db`), pg-boss (`apps/worker`). Logging via `@curlprit/log`, a pino wrapper (no `console`):
`logger.info({ runId }, 'message')`, errors as `{ err }`.
Messages to Slack go through `@curlprit/notifications`, one file per provider.
Not decided yet: the chaos target API and a shared pure-logic package. Don't add them without asking.

## Commands

- `vp run dev`: all apps (client :5190, server :4100, worker)
- `vp check`: format, lint, typecheck · `vp fmt`: format · `vp test run`: tests
- `bun run db:generate` / `bun run db:migrate`: Drizzle migrations · `bun run seed:owner`: an account from `.env`
- Env: one `.env` at the repo root (copy `.env.example`); every app loads it.
- Deploy: one `Dockerfile` image runs web (Hono also serves the built client), worker and migrations; `docker-compose.yml`
  is for Dokploy (`adr/0008`). A new workspace package needs its `package.json` copied in the `Dockerfile`.
- Tests import from `vite-plus/test`. They need Postgres running and use `TEST_DATABASE_URL` (created and
  migrated automatically; the name must end in `_test`). Run `vp check` and `vp test run` before calling work done.

## Ownership

Every check belongs to a user. Server functions that touch checks, runs or incidents take the `userId` from
`c.get('userId')`, and answer 404 for someone else's. Add new routes to `ownership.test.ts`.

## Context

- Portfolio project for backend-focused full-stack roles. Favor depth, tests and clear
  design decisions over feature count. Protect the v1 "Out" list in the plan.
- Every milestone should end in something demo-able.

## Principles

- Facts come from code (diffs, timings, correlations); the AI explains and ranks them, with
  evidence links. Never send unmasked secrets to the model.
- Keep infra minimal: Postgres for data and jobs (pg-boss); no Redis unless justified.
- Record significant decisions as ADRs in `adr/` at the repo root (committed, unlike `docs/`).
