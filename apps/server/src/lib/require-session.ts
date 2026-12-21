import { createMiddleware } from 'hono/factory'

import type { Session } from './auth'

export type AppEnv = { Variables: { session: Session | null } }

/** Checks only that someone is signed in, not what they may access. */
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('session')) return c.json({ error: 'Not signed in' }, 401)
  return next()
})
