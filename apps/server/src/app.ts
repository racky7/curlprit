import { sql as rawSql } from 'drizzle-orm'
import { Hono } from 'hono'
import { cors } from 'hono/cors'

import { auth, type Session } from './lib/auth'
import { db } from './lib/db'
import { env } from './lib/env'

type Variables = { session: Session | null }

const routes = new Hono<{ Variables: Variables }>()
  .use('/api/*', cors({ origin: env.WEB_ORIGIN, credentials: true }))
  // Better Auth handles its own routes; registered before the session lookup below.
  .on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))
  .use('/api/*', async (c, next) => {
    c.set('session', await auth.api.getSession({ headers: c.req.raw.headers }))
    await next()
  })
  .get('/api/health', async (c) => {
    try {
      await db.execute(rawSql`select 1`)
      return c.json({ ok: true, database: 'up' as const })
    } catch {
      return c.json({ ok: false, database: 'down' as const }, 503)
    }
  })
  .get('/api/me', (c) => {
    const session = c.get('session')
    if (!session) return c.json({ error: 'Not signed in' }, 401)
    return c.json({
      user: { id: session.user.id, email: session.user.email, name: session.user.name },
    })
  })

export const app = routes

/** Imported by the client app for an end-to-end typed client (`hc<AppType>`). */
export type AppType = typeof routes
