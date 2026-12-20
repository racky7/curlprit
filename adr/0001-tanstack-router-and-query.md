# 0001: TanStack Router and TanStack Query for the web client

- Status: accepted
- Date: 2026-12-20

## Context

`apps/client` is a single-page React app behind one Owner sign-in. It needs routing with
auth guards and breadcrumbs, and it will read a lot of server state (checks, runs,
incidents) that should be cached, refetched and invalidated after mutations. The client
should also follow the same layout as the author's other React clients, so moving between
projects costs nothing.

## Decision

- **Routing: TanStack Router with file-based routes** (`@tanstack/router-plugin`, with
  automatic code splitting). The plugin writes `src/routeTree.gen.ts`, which is committed and
  skipped by format and lint. Routes, params and search params are type-checked; a link to an
  unknown path fails `vp check`.
- **Auth** runs in `beforeLoad` on the pathless `_authenticated` layout, which redirects to
  `/sign-in?redirect=…` instead of rendering and then bouncing, and puts the session in route
  context for the pages below it.
- **Server state: TanStack Query.** One `QueryClient` (`lib/query.ts`) is shared by React and
  the router context. Each resource gets a module in `queries/` holding its query keys,
  fetchers and the `get…FromQueryClient` helpers that guards and loaders call.
- **Breadcrumbs** come from each route's `staticData.crumb`.

### Layout of `apps/client/src`

```
main.tsx              router + providers
routeTree.gen.ts      generated
routes/               one file per route; `-components/` holds that route's private parts
  __root.tsx
  _authenticated.tsx  guard + app shell
  _authenticated/…
  sign-in/
components/<name>/    shared components: `<name>.tsx` + `index.ts`, sub-parts in `components/`
components/ui/        shadcn primitives
queries/<resource>.ts query keys, fetchers, cache helpers
hooks/use-*.ts        shared hooks (e.g. mutations used in more than one place)
lib/                  clients (api, auth-client, query) and pure helpers
```

## Consequences

- Signing in or out clears the Query cache: nothing cached belongs to the new state.
- Server data goes through `queries/`, with the Hono `hc` client doing the fetch; no ad-hoc
  `useEffect` fetching.
- `defaultPreloadStaleTime: 0` leaves caching to Query, so preloading on hover runs loaders
  against the Query cache rather than the router's own.
