import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { Hono } from 'hono'
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { decryptSecret } from '@curlprit/db/secrets'
import { testDatabaseUrl } from '@curlprit/db/test-database'

import type { Session } from '../lib/auth'
import { handleError } from '../lib/handle-error'
import type { AppEnv } from '../lib/require-session'
import { createSlackRoutes } from './slack'

const { check, incident, notification, slackConnection } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })
const secretsKey = randomBytes(32)
const TOKEN = 'xoxb-test-token-abcd'

/** What Slack answers to each method. */
let answers: Record<string, object>
let requests: { method: string; authorization?: string; fields: Record<string, string> }[]
let server: Server
let apiUrl: string

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const fields = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    const method = request.url?.slice(1) ?? ''
    requests.push({ method, authorization: request.headers.authorization, fields })
    response
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify(answers[method] ?? {}))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
beforeEach(async () => {
  requests = []
  answers = {
    'auth.test': { ok: true, team_id: 'T1', team: 'Acme' },
    'conversations.list': {
      ok: true,
      channels: [
        { id: 'C2', name: 'random' },
        { id: 'C1', name: 'alerts', is_private: true },
      ],
    },
    'conversations.info': { ok: true, channel: { id: 'C1', name: 'alerts' } },
    'chat.postMessage': { ok: true, channel: 'C1', ts: '1.2' },
  }
  await db.delete(slackConnection)
  await db.delete(check)
})
afterAll(async () => {
  await db.delete(slackConnection)
  await db.delete(check)
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await close()
})

async function request(
  method: string,
  path = '',
  json?: object,
  { session = { user: {} } as Session | null, key = secretsKey } = {},
) {
  const app = new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('session', session)
      await next()
    })
    .route('/slack', createSlackRoutes(db, { secretsKey: key, apiUrl }))
    .onError(handleError)
  const response = await app.request(`/slack${path}`, {
    method,
    ...(json && { body: JSON.stringify(json), headers: { 'content-type': 'application/json' } }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

const connect = (token = TOKEN) => request('PUT', '', { token })
const chooseChannel = () => request('PATCH', '', { channelId: 'C1' })
const slackError = (error: string) => ({ ok: false, error })

test.each([
  ['GET', ''],
  ['PUT', ''],
  ['PATCH', ''],
  ['DELETE', ''],
  ['GET', '/channels'],
  ['POST', '/test'],
])('%s %s needs a session', async (method, path) => {
  expect(await request(method, path, undefined, { session: null })).toEqual({
    status: 401,
    body: { error: 'Not signed in' },
  })
})

describe('connecting', () => {
  test('saves the token encrypted, and never returns it', async () => {
    expect(await request('GET')).toEqual({ status: 200, body: { slack: null } })

    const slack = {
      teamName: 'Acme',
      tokenHint: 'abcd',
      channel: null,
      lastError: null,
      needsToken: false,
    }
    expect(await connect(` ${TOKEN}\n`)).toEqual({ status: 200, body: { slack } })
    expect(await request('GET')).toEqual({ status: 200, body: { slack } })
    expect(requests[0]?.authorization).toBe(`Bearer ${TOKEN}`)

    const [saved] = await db.select().from(slackConnection)
    expect(JSON.stringify(saved)).not.toContain(TOKEN)
    expect(decryptSecret(secretsKey, 'slack.bot_token', saved?.botTokenEncrypted ?? '')).toBe(TOKEN)
  })

  test('refuses anything but a bot token, without repeating it or asking Slack', async () => {
    const { status, body } = await connect('xoxp-user-token')
    expect(status).toBe(400)
    expect(body.issues).toEqual([
      { path: 'token', message: 'Paste the Bot User OAuth Token. It starts with xoxb-' },
    ])
    expect(JSON.stringify(body)).not.toContain('xoxp-user-token')
    expect(requests).toEqual([])
  })

  test.each([
    ['auth.test', 'invalid_auth', 400, "Slack doesn't accept this token. Copy it again"],
    [
      'conversations.list',
      'missing_scope',
      400,
      'The Slack app is missing a permission. Create a new one from this page',
    ],
    ['auth.test', 'internal_error', 502, "Couldn't reach Slack. Try again in a minute"],
  ])('that fails on %s with %s keeps the old connection', async (method, code, status, error) => {
    await connect()
    const before = await db.select().from(slackConnection)
    answers[method] = slackError(code)
    expect(await connect('xoxb-other')).toMatchObject({ status, body: { error } })
    expect(await db.select().from(slackConnection)).toEqual(before)
  })

  test('again keeps the channel in the same workspace, and clears it in another', async () => {
    await connect()
    await chooseChannel()
    expect((await connect('xoxb-new-1111')).body.slack).toMatchObject({
      tokenHint: '1111',
      channel: { id: 'C1', name: 'alerts' },
    })
    answers['auth.test'] = { ok: true, team_id: 'T2', team: 'Other' }
    expect((await connect()).body.slack).toMatchObject({ teamName: 'Other', channel: null })
  })
})

describe('the channel', () => {
  test('is picked from a list sorted by name', async () => {
    await connect()
    expect(await request('GET', '/channels')).toEqual({
      status: 200,
      body: {
        channels: [
          { id: 'C1', name: 'alerts', isPrivate: true },
          { id: 'C2', name: 'random', isPrivate: false },
        ],
        hasMore: false,
      },
    })
  })

  test("is saved with Slack's name for it", async () => {
    await connect()
    expect((await chooseChannel()).body.slack.channel).toEqual({ id: 'C1', name: 'alerts' })
    expect(requests.at(-1)).toMatchObject({
      method: 'conversations.info',
      fields: { channel: 'C1' },
    })
  })

  test.each([
    [slackError('channel_not_found'), "Curlprit can't post there. Invite the bot, then try again"],
    [
      { ok: true, channel: { id: 'C1', name: 'old', is_archived: true } },
      'This channel is archived',
    ],
    [slackError('new_error'), 'Slack answered with an error: new_error'],
  ])('is not saved after %o', async (answer, error) => {
    await connect()
    answers['conversations.info'] = answer
    expect(await chooseChannel()).toMatchObject({ status: 400, body: { error } })
    expect((await request('GET')).body.slack.channel).toBeNull()
  })
})

test('the test message goes to the saved channel', async () => {
  await connect()
  expect(await request('POST', '/test')).toMatchObject({
    status: 409,
    body: { error: 'Choose a channel first' },
  })
  await chooseChannel()
  expect(await request('POST', '/test')).toEqual({ status: 204, body: null })
  expect(requests.at(-1)).toMatchObject({ method: 'chat.postMessage', fields: { channel: 'C1' } })
})

test('disconnecting deletes the token', async () => {
  await connect()
  expect(await request('DELETE')).toEqual({ status: 204, body: null })
  expect(await db.$count(slackConnection)).toBe(0)
  expect(await request('GET', '/channels')).toMatchObject({
    status: 409,
    body: { error: 'Connect Slack first' },
  })
})

test('a token saved with another key has to be entered again', async () => {
  await connect()
  const otherKey = { key: randomBytes(32) }
  expect((await request('GET', '', undefined, otherKey)).body.slack.needsToken).toBe(true)
  expect(await request('GET', '/channels', undefined, otherKey)).toMatchObject({
    status: 409,
    body: { error: "The saved token can't be read. Paste it again" },
  })
})

test('the last error is from the newest alert, until the connection changes', async () => {
  await connect()
  await chooseChannel()
  const [createdCheck] = await db
    .insert(check)
    .values({
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!createdCheck) throw new Error('Insert returned no check')
  const now = new Date()
  const [createdIncident] = await db
    .insert(incident)
    .values({ checkId: createdCheck.id, startedAt: now, openedAt: now })
    .returning()
  if (!createdIncident) throw new Error('Insert returned no incident')
  const incidentId = createdIncident.id
  const lastError = async () => (await request('GET')).body.slack.lastError

  await db
    .insert(notification)
    .values({ incidentId, type: 'opened', status: 'failed', error: 'is_archived' })
  expect(await lastError()).toBe('is_archived')
  await db.insert(notification).values({ incidentId, type: 'recovered' })
  expect(await lastError()).toBe('is_archived')
  await connect()
  expect(await lastError()).toBeNull()
})
