import { Hono } from 'hono'
import * as z from 'zod'

import type { Db } from '@curlprit/db'

import { requireSession, type SignedInEnv } from '../lib/require-session'
import { validate } from '../lib/validate'
import { getIncident, listIncidents } from '../services/incidents'

const incidentId = z.uuid('Not a valid incident id')
const params = validate('param', z.object({ id: incidentId }))
const listQuery = validate('query', z.object({ before: incidentId.optional() }))

/** Takes the database so tests can pass their own. */
export function createIncidentsRoutes(db: Db) {
  return new Hono<SignedInEnv>()
    .use(requireSession)
    .get('/', listQuery, async function handleListIncidents(c) {
      return c.json(await listIncidents(db, c.get('userId'), c.req.valid('query').before))
    })
    .get('/:id', params, async function handleGetIncident(c) {
      const incident = await getIncident(db, c.get('userId'), c.req.valid('param').id)
      return incident ? c.json({ incident }) : c.json({ error: 'Incident not found' }, 404)
    })
}
