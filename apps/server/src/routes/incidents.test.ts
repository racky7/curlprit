import { Hono } from 'hono'
import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { testDatabaseUrl } from '@curlprit/db/test-database'

import type { Session } from '../lib/auth'
import { handleError } from '../lib/handle-error'
import type { AppEnv } from '../lib/require-session'
import { createIncidentsRoutes } from './incidents'

const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const MISSING_ID = '3f0e8a52-6d0b-4f0e-9d55-0b7a4f1f2c11'
const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)

async function request(path = '', session: Session | null = { user: {} } as Session) {
  const app = new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('session', session)
      await next()
    })
    .route('/api/incidents', createIncidentsRoutes(db))
    .onError(handleError)
  const response = await app.request(`/api/incidents${path}`)
  return { status: response.status, body: JSON.parse(await response.text()) }
}

async function insertCheck(name: string) {
  const headers = [{ name: 'X-Api-Key', value: 'test-key' }]
  const [created] = await db
    .insert(schema.check)
    .values({
      name,
      config: { method: 'GET', url: 'https://api.example.com/health', headers, body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  return created.id
}

/** Opened at `opened` minutes, and recovered within a minute unless it's still open. */
async function insertIncident(checkId: string, opened: number, isOpen = false) {
  const [created] = await db
    .insert(schema.incident)
    .values({
      checkId,
      startedAt: minute(opened - 1),
      openedAt: minute(opened),
      ...(!isOpen && {
        recoveredAt: minute(opened + 0.5),
        resolvedAt: minute(opened + 1),
        resolvedReason: 'recovered',
      }),
    })
    .returning()
  if (!created) throw new Error('Insert returned no incident')
  return created.id
}

const idsOf = (body: { incidents: { id: string }[] }) => body.incidents.map(({ id }) => id)

beforeEach(async () => {
  await db.delete(schema.check)
})
afterAll(async () => {
  await db.delete(schema.check)
  await close()
})

test.each(['', `/${MISSING_ID}`])('GET %s needs a session', async (path) => {
  expect(await request(path, null)).toEqual({ status: 401, body: { error: 'Not signed in' } })
})

test('lists open incidents first, then the newest', async () => {
  const first = await insertCheck('First')
  const second = await insertCheck('Second')
  const oldest = await insertIncident(first, 0)
  const open = await insertIncident(second, 5, true)
  const newest = await insertIncident(first, 10)

  const { status, body } = await request()
  expect(status).toBe(200)
  expect(idsOf(body)).toEqual([open, newest, oldest])
  expect(body.hasMore).toBe(false)
  expect(body.incidents[0]).toEqual({
    id: open,
    checkName: 'Second',
    startedAt: minute(4).toISOString(),
    recoveredAt: null,
    resolvedAt: null,
    resolvedReason: null,
  })
})

test('paging shows every incident once, even ones that opened together', async () => {
  const resolved = await insertCheck('Resolved')
  const inserted = [await insertIncident(await insertCheck('Open'), 0, true)]
  for (let i = 0; i < 100; i++) inserted.push(await insertIncident(resolved, 1))

  const first = (await request()).body
  const second = (await request(`?before=${idsOf(first).at(-1)}`)).body
  const third = (await request(`?before=${idsOf(second).at(-1)}`)).body

  expect([first, second, third].map((page) => page.hasMore)).toEqual([true, true, false])
  const seen = [first, second, third].flatMap(idsOf)
  expect(seen).toHaveLength(101)
  expect(new Set(seen)).toEqual(new Set(inserted))
  expect(seen[0]).toBe(inserted[0])
})

test('returns one incident with its check, without the request headers', async () => {
  const checkId = await insertCheck('Health check')
  const id = await insertIncident(checkId, 5)
  expect(await request(`/${id}`)).toEqual({
    status: 200,
    body: {
      incident: {
        id,
        checkId,
        startedAt: minute(4).toISOString(),
        openedAt: minute(5).toISOString(),
        recoveredAt: minute(5.5).toISOString(),
        resolvedAt: minute(6).toISOString(),
        resolvedReason: 'recovered',
        check: { name: 'Health check', method: 'GET', url: 'https://api.example.com/health' },
        notifications: [],
      },
    },
  })
})

test('returns the notifications of an incident, oldest first', async () => {
  const incidentId = await insertIncident(await insertCheck('Health check'), 5)
  await db.insert(schema.notification).values([
    {
      incidentId,
      type: 'recovered',
      status: 'failed',
      createdAt: minute(6),
      error: 'not_in_channel',
    },
    {
      incidentId,
      type: 'opened',
      status: 'sent',
      createdAt: minute(5),
      sentAt: minute(5.5),
      slackChannelId: 'C1',
      slackTs: '1.2',
    },
  ])
  const { body } = await request(`/${incidentId}`)
  expect(body.incident.notifications).toEqual([
    {
      type: 'opened',
      status: 'sent',
      createdAt: minute(5).toISOString(),
      sentAt: minute(5.5).toISOString(),
      error: null,
    },
    {
      type: 'recovered',
      status: 'failed',
      createdAt: minute(6).toISOString(),
      sentAt: null,
      error: 'not_in_channel',
    },
  ])
})

test('answers 404 for a missing incident, and 400 for a bad id', async () => {
  expect(await request(`/${MISSING_ID}`)).toEqual({
    status: 404,
    body: { error: 'Incident not found' },
  })
  for (const [path, field] of [
    ['/not-a-uuid', 'id'],
    ['?before=not-a-uuid', 'before'],
  ]) {
    const { status, body } = await request(path)
    expect(status).toBe(400)
    expect(body.issues[0].path).toBe(field)
  }
})
