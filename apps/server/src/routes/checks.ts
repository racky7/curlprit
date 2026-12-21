import { Hono } from 'hono'
import * as z from 'zod'

import type { Db } from '@curlprit/db'
import { createCheckSchema, updateCheckSchema } from '@curlprit/db/checks'

import { invalidInput } from '../lib/invalid-input'
import { requireSession, type AppEnv } from '../lib/require-session'
import { validate } from '../lib/validate'
import { createCheck, deleteCheck, getCheck, listChecks, updateCheck } from '../services/checks'

const params = validate('param', z.object({ id: z.uuid('Not a valid check id') }))
const NOT_FOUND = { error: 'Check not found' }

/** Takes the database so tests can pass their own. */
export function createChecksRoutes(db: Db) {
  return new Hono<AppEnv>()
    .use(requireSession)
    .get('/', async (c) => c.json({ checks: await listChecks(db) }))
    .post('/', validate('json', createCheckSchema), async (c) =>
      c.json({ check: await createCheck(db, c.req.valid('json')) }, 201),
    )
    .get('/:id', params, async (c) => {
      const check = await getCheck(db, c.req.valid('param').id)
      return check ? c.json({ check }) : c.json(NOT_FOUND, 404)
    })
    .patch('/:id', params, validate('json', updateCheckSchema), async (c) => {
      const result = await updateCheck(db, c.req.valid('param').id, c.req.valid('json'))
      switch (result.status) {
        case 'updated':
          return c.json({ check: result.check })
        case 'invalid':
          return c.json(invalidInput(result.error), 400)
        case 'not-found':
          return c.json(NOT_FOUND, 404)
      }
    })
    .delete('/:id', params, async (c) => {
      const deleted = await deleteCheck(db, c.req.valid('param').id)
      return deleted ? c.body(null, 204) : c.json(NOT_FOUND, 404)
    })
}
