import { Hono } from 'hono'
import * as z from 'zod'

import type { Db } from '@curlprit/db'
import { createCheckSchema, updateCheckSchema } from '@curlprit/db/checks'

import { invalidInput } from '../lib/invalid-input'
import { requireSession, type SignedInEnv } from '../lib/require-session'
import { validate } from '../lib/validate'
import { createCheck, deleteCheck, getCheck, listChecks, updateCheck } from '../services/checks'
import { getRun, getUptime, listRuns } from '../services/runs'

const params = validate('param', z.object({ id: z.uuid('Not a valid check id') }))
const runParams = validate(
  'param',
  z.object({ id: z.uuid('Not a valid check id'), runId: z.uuid('Not a valid run id') }),
)
const time = z.iso
  .datetime('Not a valid time')
  .transform((value) => new Date(value))
  .optional()
const runsQuery = validate('query', z.object({ from: time, before: time }))
const uptimeQuery = validate('query', z.object({ period: z.enum(['24h', '7d', '30d']) }))
const NOT_FOUND = { error: 'Check not found' }

/** Takes the database so tests can pass their own. */
export function createChecksRoutes(db: Db) {
  return new Hono<SignedInEnv>()
    .use(requireSession)
    .get('/', async function handleListChecks(c) {
      return c.json({ checks: await listChecks(db, c.get('userId')) })
    })
    .post('/', validate('json', createCheckSchema), async function handleCreateCheck(c) {
      return c.json({ check: await createCheck(db, c.get('userId'), c.req.valid('json')) }, 201)
    })
    .get('/:id', params, async function handleGetCheck(c) {
      const check = await getCheck(db, c.get('userId'), c.req.valid('param').id)
      return check ? c.json({ check }) : c.json(NOT_FOUND, 404)
    })
    .patch(
      '/:id',
      params,
      validate('json', updateCheckSchema),
      async function handleUpdateCheck(c) {
        const result = await updateCheck(
          db,
          c.get('userId'),
          c.req.valid('param').id,
          c.req.valid('json'),
        )
        switch (result.status) {
          case 'updated':
            return c.json({ check: result.check })
          case 'invalid':
            return c.json(invalidInput(result.error), 400)
          case 'not-found':
            return c.json(NOT_FOUND, 404)
        }
      },
    )
    .delete('/:id', params, async function handleDeleteCheck(c) {
      const deleted = await deleteCheck(db, c.get('userId'), c.req.valid('param').id)
      return deleted ? c.body(null, 204) : c.json(NOT_FOUND, 404)
    })
    .get('/:id/runs', params, runsQuery, async function handleListRuns(c) {
      const { id } = c.req.valid('param')
      const userId = c.get('userId')
      if (!(await getCheck(db, userId, id))) return c.json(NOT_FOUND, 404)
      return c.json(await listRuns(db, userId, id, c.req.valid('query')))
    })
    .get('/:id/uptime', params, uptimeQuery, async function handleGetUptime(c) {
      const { id } = c.req.valid('param')
      const userId = c.get('userId')
      if (!(await getCheck(db, userId, id))) return c.json(NOT_FOUND, 404)
      return c.json({ bars: await getUptime(db, userId, id, c.req.valid('query').period) })
    })
    .get('/:id/runs/:runId', runParams, async function handleGetRun(c) {
      const { id, runId } = c.req.valid('param')
      const run = await getRun(db, c.get('userId'), id, runId)
      return run ? c.json({ run }) : c.json({ error: 'Run not found' }, 404)
    })
}
