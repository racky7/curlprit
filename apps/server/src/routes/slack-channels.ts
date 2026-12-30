import { Hono } from 'hono'
import * as z from 'zod'

import type { Db } from '@curlprit/db'
import { createSlackChannelSchema, updateSlackChannelSchema } from '@curlprit/db/slack'

import { requireSession, type SignedInEnv } from '../lib/require-session'
import { validate } from '../lib/validate'
import {
  createSlackChannel,
  deleteSlackChannel,
  listSlackChannels,
  testSlackChannel,
  testWebhookUrl,
  updateSlackChannel,
} from '../services/slack-channels'

const NOT_FOUND = { error: 'Slack channel not found' }
const params = validate('param', z.object({ id: z.uuid('Not a valid Slack channel id') }))

/** Takes the database so tests can pass their own. */
export function createSlackChannelsRoutes(db: Db) {
  return new Hono<SignedInEnv>()
    .use(requireSession)
    .get('/', async function handleListSlackChannels(c) {
      return c.json({ channels: await listSlackChannels(db, c.get('userId')) })
    })
    .post(
      '/',
      validate('json', createSlackChannelSchema),
      async function handleCreateSlackChannel(c) {
        const channel = await createSlackChannel(db, c.get('userId'), c.req.valid('json'))
        return c.json({ channel }, 201)
      },
    )
    .post(
      '/test',
      validate('json', createSlackChannelSchema.pick({ webhookUrl: true })),
      async function handleTestWebhookUrl(c) {
        await testWebhookUrl(c.req.valid('json').webhookUrl)
        return c.body(null, 204)
      },
    )
    .patch(
      '/:id',
      params,
      validate('json', updateSlackChannelSchema),
      async function handleUpdateSlackChannel(c) {
        const { id } = c.req.valid('param')
        const channel = await updateSlackChannel(db, c.get('userId'), id, c.req.valid('json'))
        return channel ? c.json({ channel }) : c.json(NOT_FOUND, 404)
      },
    )
    .post('/:id/test', params, async function handleTestSlackChannel(c) {
      const sent = await testSlackChannel(db, c.get('userId'), c.req.valid('param').id)
      return sent ? c.body(null, 204) : c.json(NOT_FOUND, 404)
    })
    .delete('/:id', params, async function handleDeleteSlackChannel(c) {
      const deleted = await deleteSlackChannel(db, c.get('userId'), c.req.valid('param').id)
      return deleted ? c.body(null, 204) : c.json(NOT_FOUND, 404)
    })
}
