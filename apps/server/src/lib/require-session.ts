import { createMiddleware } from 'hono/factory'

import type { Session } from './auth'

export type AppEnv = { Variables: { session: Session | null } }

/** For routes behind `requireSession`, which know who is asking. */
export type SignedInEnv = { Variables: AppEnv['Variables'] & { userId: string } }

/** Checks only that someone is signed in. Pass `userId` on, to reach only what is theirs. */
export const requireSession = createMiddleware<SignedInEnv>(async (c, next) => {
  const session = c.get('session')
  if (!session) return c.json({ error: 'Not signed in' }, 401)
  c.set('userId', session.user.id)
  return next()
})
