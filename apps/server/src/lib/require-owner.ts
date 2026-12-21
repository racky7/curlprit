import { createMiddleware } from 'hono/factory'

import type { Session } from './auth'

export type AppEnv = { Variables: { session: Session | null } }

/** Any session is the Owner's: sign-up is disabled and v1 has one account (FR-11.1). */
export const requireOwner = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('session')) return c.json({ error: 'Not signed in' }, 401)
  return next()
})
