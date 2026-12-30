# 0008: One image, deployed on Dokploy

- Status: accepted
- Date: 2026-12-30

## Context

Curlprit has a React app, an API and a worker, and needs to run on a server with Dokploy. The React app calls
`/api` on its own address, so that login cookies work without extra settings.

## Decision

- **Hono serves the built React app** next to the API. The build is only static files, and one address needs no
  proxy rules.
- **One Docker image** runs as the web app, the worker or the migrations, depending on the command. They share
  the same packages.
- **One Docker Compose service in Dokploy.** The migrations run first on every deploy, and nothing else starts if
  they fail.
- **Postgres is a separate Dokploy database**, so deleting or redeploying the app can't delete the data.

A container for each app was the alternative. The React app could then be deployed without restarting the API, but
it needs a second web server that forwards `/api`.

## Consequences

- The web app and the worker are always the same version, and are deployed together.
- A deploy has a few seconds of downtime, as Compose replaces containers one after the other.
- Migrations run while the old version is still up, so they must not break it.
- The worker is on the same network as Dokploy's own services. Private addresses have to be blocked before
  strangers can create checks (see 0006).
