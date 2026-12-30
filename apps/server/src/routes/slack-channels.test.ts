import { Hono } from 'hono'
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { MAX_SLACK_CHANNELS } from '@curlprit/db/slack'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import type { Session } from '../lib/auth'
import { handleError } from '../lib/handle-error'
import type { AppEnv } from '../lib/require-session'
import { createSlackChannelsRoutes } from './slack-channels'

const { slackChannel } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/secret'
const newChannel = { name: '#alerts', webhookUrl: WEBHOOK_URL }

/** Stands in for Slack. */
const slack = vi.fn(async (_url: string, _init: RequestInit) => new Response('ok'))
let userId: string

async function request(method: string, path = '', json?: object, isSignedIn = true) {
  const app = new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('session', isSignedIn ? ({ user: { id: userId } } as Session) : null)
      await next()
    })
    .route('/api/slack-channels', createSlackChannelsRoutes(db))
    .onError(handleError)
  const response = await app.request(`/api/slack-channels${path}`, {
    method,
    ...(json && { body: JSON.stringify(json), headers: { 'content-type': 'application/json' } }),
  })
  const text = await response.text()
  // Whatever happens, the URL stays on the server.
  expect(text).not.toContain('secret')
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

beforeEach(async () => {
  vi.stubGlobal('fetch', slack)
  slack.mockClear()
  await db.delete(slackChannel)
  userId = await insertTestUser(db)
})
afterEach(() => void vi.unstubAllGlobals())
afterAll(async () => {
  await db.delete(slackChannel)
  await close()
})

test('needs a session', async () => {
  expect((await request('GET', '', undefined, false)).status).toBe(401)
  expect((await request('POST', '', newChannel, false)).status).toBe(401)
  expect(slack).not.toHaveBeenCalled()
})

test('adds a channel without posting to it, then lists and removes it', async () => {
  const { status, body } = await request('POST', '', newChannel)
  expect(status).toBe(201)
  expect(body.channel).toEqual({
    id: expect.any(String),
    name: '#alerts',
    lastError: null,
    createdAt: expect.any(String),
  })
  expect(slack).not.toHaveBeenCalled()

  expect((await request('GET')).body).toEqual({ channels: [body.channel] })
  expect((await request('DELETE', `/${body.channel.id}`)).status).toBe(204)
  expect((await request('GET')).body).toEqual({ channels: [] })
  expect((await request('DELETE', `/${body.channel.id}`)).status).toBe(404)
})

test('tests a URL without saving it', async () => {
  const { webhookUrl } = newChannel
  expect((await request('POST', '/test', { webhookUrl })).status).toBe(204)
  expect(slack).toHaveBeenCalledOnce()
  expect(slack.mock.calls[0]![0]).toBe(WEBHOOK_URL)

  slack.mockResolvedValueOnce(new Response('no_service', { status: 404 }))
  expect(await request('POST', '/test', { webhookUrl })).toMatchObject({
    status: 400,
    body: { error: 'Slack refused the message (no_service)' },
  })
  expect(await db.$count(slackChannel)).toBe(0)
})

test('edits the name alone, or with a new URL, which clears the old error', async () => {
  const [created] = await db
    .insert(slackChannel)
    .values({ ...newChannel, userId, lastError: 'An older problem' })
    .returning()
  const readChannel = async () => (await db.select().from(slackChannel))[0]

  const renamed = await request('PATCH', `/${created?.id}`, { name: 'Payments' })
  expect(renamed).toMatchObject({ status: 200, body: { channel: { name: 'Payments' } } })
  expect(await readChannel()).toEqual({ ...created, name: 'Payments' })

  const webhookUrl = 'https://hooks.slack.com/services/T000/B000/another_secret'
  await request('PATCH', `/${created?.id}`, { name: 'Payments', webhookUrl })
  expect(await readChannel()).toMatchObject({ webhookUrl, lastError: null })
  expect(slack).not.toHaveBeenCalled()
})

test.each([
  ['POST', ''],
  ['POST', '/test'],
  ['PATCH', '/3f0e8a52-6d0b-4f0e-9d55-0b7a4f1f2c11'],
])('%s %s refuses any other address, without calling it', async (method, path) => {
  const { status, body } = await request(method, path, {
    name: 'Inside',
    webhookUrl: 'http://localhost:4100/secret',
  })
  expect(status).toBe(400)
  expect(body.issues).toMatchObject([{ path: 'webhookUrl' }])
  expect(slack).not.toHaveBeenCalled()
})

test('stops at the limit', async () => {
  await db
    .insert(slackChannel)
    .values(Array.from({ length: MAX_SLACK_CHANNELS }, () => ({ ...newChannel, userId })))
  expect((await request('POST', '', newChannel)).status).toBe(409)
  expect(await db.$count(slackChannel)).toBe(MAX_SLACK_CHANNELS)
})

test('sends a test message to a saved channel, and keeps how it went', async () => {
  const [channel] = await db
    .insert(slackChannel)
    .values({ ...newChannel, userId, lastError: 'An older problem' })
    .returning()
  const readLastError = async () => (await db.select().from(slackChannel))[0]?.lastError

  expect((await request('POST', `/${channel?.id}/test`)).status).toBe(204)
  expect(slack).toHaveBeenCalledOnce()
  expect(slack.mock.calls[0]![0]).toBe(WEBHOOK_URL)
  expect(await readLastError()).toBeNull()

  slack.mockResolvedValueOnce(new Response('no_service', { status: 404 }))
  const error = 'Slack refused the message (no_service)'
  expect(await request('POST', `/${channel?.id}/test`)).toMatchObject({
    status: 502,
    body: { error },
  })
  expect(await readLastError()).toBe(error)
})
