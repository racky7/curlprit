import { fileURLToPath } from 'node:url'

import { sql as rawSql } from 'drizzle-orm'
import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { auth } from './lib/auth'
import { db } from './lib/db'
import { env } from './lib/env'
import { handleError } from './lib/handle-error'
import type { AppEnv } from './lib/require-session'
import { createChecksRoutes } from './routes/checks'
import { createClientRoutes } from './routes/client'
import { createIncidentsRoutes } from './routes/incidents'
import { createSlackChannelsRoutes } from './routes/slack-channels'

const routes = new Hono<AppEnv>()
  .use('/api/*', cors({ origin: env.WEB_ORIGIN, credentials: true }))
  // Better Auth handles its own routes; registered before the session lookup below.
  .on(['GET', 'POST'], '/api/auth/*', function handleAuth(c) {
    return auth.handler(c.req.raw)
  })
  .use('/api/*', async function loadSession(c, next) {
    c.set('session', await auth.api.getSession({ headers: c.req.raw.headers }))
    await next()
  })
  .get('/api/health', async function handleHealth(c) {
    try {
      await db.execute(rawSql`select 1`)
      return c.json({ ok: true, database: 'up' as const })
    } catch {
      return c.json({ ok: false, database: 'down' as const }, 503)
    }
  })
  .get('/api/me', function handleGetMe(c) {
    const session = c.get('session')
    if (!session) return c.json({ error: 'Not signed in' }, 401)
    return c.json({
      user: { id: session.user.id, email: session.user.email, name: session.user.name },
    })
  })
  .route('/api/checks', createChecksRoutes(db))
  .route('/api/incidents', createIncidentsRoutes(db))
  .route('/api/slack-channels', createSlackChannelsRoutes(db))

const clientDist = fileURLToPath(new URL('../../client/dist', import.meta.url))

export const app = routes.onError(handleError).route('/', createClientRoutes(clientDist))

/** Imported by the client app for an end-to-end typed client (`hc<AppType>`). */
export type AppType = typeof routes
