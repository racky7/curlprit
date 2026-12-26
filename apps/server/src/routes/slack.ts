import { Hono } from 'hono'
import * as z from 'zod'

import type { Db } from '@curlprit/db'

import { requireSession, type AppEnv } from '../lib/require-session'
import { validate } from '../lib/validate'
import {
  chooseSlackChannel,
  connectSlack,
  disconnectSlack,
  getSlackConnection,
  listSlackChannels,
  sendSlackTest,
  type SlackOptions,
} from '../services/slack'

const connectBody = validate(
  'json',
  z.object({
    token: z
      .string()
      .trim()
      .regex(/^xoxb-[\w-]+$/, 'Paste the Bot User OAuth Token. It starts with xoxb-'),
  }),
)
const channelBody = validate('json', z.object({ channelId: z.string().min(1, 'Choose a channel') }))

/** Takes the database and options so tests can pass their own. */
export function createSlackRoutes(db: Db, options: SlackOptions) {
  return new Hono<AppEnv>()
    .use(requireSession)
    .get('/', async function handleGetSlack(c) {
      return c.json({ slack: await getSlackConnection(db, options) })
    })
    .put('/', connectBody, async function handleConnectSlack(c) {
      await connectSlack(db, options, c.req.valid('json').token)
      return c.json({ slack: await getSlackConnection(db, options) })
    })
    .patch('/', channelBody, async function handleChooseSlackChannel(c) {
      await chooseSlackChannel(db, options, c.req.valid('json').channelId)
      return c.json({ slack: await getSlackConnection(db, options) })
    })
    .delete('/', async function handleDisconnectSlack(c) {
      await disconnectSlack(db)
      return c.body(null, 204)
    })
    .get('/channels', async function handleListSlackChannels(c) {
      return c.json(await listSlackChannels(db, options))
    })
    .post('/test', async function handleSendSlackTest(c) {
      await sendSlackTest(db, options)
      return c.body(null, 204)
    })
}
