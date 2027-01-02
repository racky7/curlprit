// Nobody can reach another user's data. Every route that takes an id or lists something belongs here.
import { Hono } from 'hono'
import { afterAll, beforeEach, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import type { Session } from '../lib/auth'
import { handleError } from '../lib/handle-error'
import type { AppEnv } from '../lib/require-session'
import { createChecksRoutes } from './checks'
import { createIncidentsRoutes } from './incidents'
import { createSlackChannelsRoutes } from './slack-channels'

const { check, checkRun, incident, slackChannel } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const NOW = new Date('2026-01-01T10:00:00Z')
const newCheck = {
  name: 'Health check',
  type: 'http' as const,
  config: {
    method: 'GET' as const,
    url: 'https://api.example.com/health',
    headers: [],
    body: null,
  },
  intervalSeconds: 60,
}

const newChannel = {
  name: 'Alerts',
  webhookUrl: 'https://hooks.slack.com/services/T000/B000/secret',
}

/** The ids of what a user owns: one check with a run and an open incident, and a Slack channel. */
type Owned = { checkId: string; runId: string; incidentId: string; channelId: string }
let mine: Owned
let theirs: Owned

async function insertOwned(id: string): Promise<Owned> {
  const userId = await insertTestUser(db, id)
  const [createdCheck] = await db
    .insert(check)
    .values({ ...newCheck, userId })
    .returning()
  if (!createdCheck) throw new Error('Insert returned no check')
  const checkId = createdCheck.id
  const [run] = await db.insert(checkRun).values({ checkId, scheduledAt: NOW }).returning()
  const [opened] = await db
    .insert(incident)
    .values({ checkId, startedAt: NOW, openedAt: NOW })
    .returning()
  const [channel] = await db
    .insert(slackChannel)
    .values({ ...newChannel, userId })
    .returning()
  if (!run || !opened || !channel) throw new Error('Insert returned no row')
  return { checkId, runId: run.id, incidentId: opened.id, channelId: channel.id }
}

const app = new Hono<AppEnv>()
  .use(async (c, next) => {
    c.set('session', { user: { id: 'me' } } as Session)
    await next()
  })
  .route('/checks', createChecksRoutes(db))
  .route('/incidents', createIncidentsRoutes(db))
  .route('/slack-channels', createSlackChannelsRoutes(db))
  .onError(handleError)

async function request(method: string, path: string, json?: object) {
  const response = await app.request(path, {
    method,
    ...(json && { body: JSON.stringify(json), headers: { 'content-type': 'application/json' } }),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

const readAll = async () => [
  await db.select().from(check).orderBy(check.id),
  await db.select().from(checkRun).orderBy(checkRun.id),
  await db.select().from(incident).orderBy(incident.id),
  await db.select().from(slackChannel).orderBy(slackChannel.id),
]

beforeEach(async () => {
  // Stands in for Slack.
  vi.stubGlobal('fetch', async () => new Response('ok'))
  await db.delete(check)
  await db.delete(slackChannel)
  mine = await insertOwned('me')
  theirs = await insertOwned('someone-else')
})
afterAll(async () => {
  vi.unstubAllGlobals()
  await db.delete(check)
  await db.delete(slackChannel)
  await close()
})

test.each<[string, (owned: Owned) => string, object?]>([
  ['GET', ({ checkId }) => `/checks/${checkId}`],
  ['PATCH', ({ checkId }) => `/checks/${checkId}`, { isActive: false }],
  ['GET', ({ checkId }) => `/checks/${checkId}/runs`],
  ['GET', ({ checkId, runId }) => `/checks/${checkId}/runs/${runId}`],
  ['GET', ({ checkId }) => `/checks/${checkId}/uptime?period=24h`],
  ['GET', ({ incidentId }) => `/incidents/${incidentId}`],
  // Last, as it works for my own.
  ['DELETE', ({ checkId }) => `/checks/${checkId}`],
  ['POST', ({ channelId }) => `/slack-channels/${channelId}/test`],
  ['PATCH', ({ channelId }) => `/slack-channels/${channelId}`, { name: 'Renamed' }],
  ['DELETE', ({ channelId }) => `/slack-channels/${channelId}`],
])("%s %s answers 404 for someone else's, and changes nothing", async (method, path, json) => {
  const before = await readAll()
  expect((await request(method, path(theirs), json)).status).toBe(404)
  expect(await readAll()).toEqual(before)
  // The same request works for my own.
  expect((await request(method, path(mine), json)).status).toBeLessThan(300)
})

test("someone else's run can't be reached through my own check", async () => {
  expect((await request('GET', `/checks/${mine.checkId}/runs/${theirs.runId}`)).status).toBe(404)
})

test('lists hold only my own', async () => {
  const { checks } = (await request('GET', '/checks')).body
  expect(checks.map(({ id }: { id: string }) => id)).toEqual([mine.checkId])
  const { incidents } = (await request('GET', '/incidents')).body
  expect(incidents.map(({ id }: { id: string }) => id)).toEqual([mine.incidentId])
  const { channels } = (await request('GET', '/slack-channels')).body
  expect(channels.map(({ id }: { id: string }) => id)).toEqual([mine.channelId])
  // Also when paging from an incident of theirs.
  const page = (await request('GET', `/incidents?before=${theirs.incidentId}`)).body
  expect(page.incidents.map(({ id }: { id: string }) => id)).not.toContain(theirs.incidentId)
})

test('a new check is mine, whatever the request says', async () => {
  const { status, body } = await request('POST', '/checks', { ...newCheck, userId: 'someone-else' })
  expect(status).toBe(201)
  expect(body.check.userId).toBe('me')
  expect((await request('PATCH', `/checks/${body.check.id}`, { userId: 'x' })).status).toBe(400)
})

test('a new Slack channel is mine, whatever the request says', async () => {
  const { status, body } = await request('POST', '/slack-channels', {
    ...newChannel,
    userId: 'someone-else',
  })
  expect(status).toBe(201)
  const { channels } = (await request('GET', '/slack-channels')).body
  expect(channels.map(({ id }: { id: string }) => id)).toContain(body.channel.id)
})
