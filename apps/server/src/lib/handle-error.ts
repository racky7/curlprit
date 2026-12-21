import { DrizzleQueryError } from 'drizzle-orm'
import type { ErrorHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'

import type { InvalidInput } from './invalid-input'
import { logger } from './logger'

/** Turns anything thrown in a route into JSON, without leaking internals. */
export const handleError: ErrorHandler = (error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message, issues: [] } satisfies InvalidInput, error.status)
  }
  // Drizzle puts the query's values in its message, and those can be a check's header secrets.
  const err = error instanceof DrizzleQueryError ? error.cause : error
  logger.error('request failed', { method: c.req.method, path: c.req.path, err })
  return c.json({ error: 'Something went wrong' }, 500)
}
