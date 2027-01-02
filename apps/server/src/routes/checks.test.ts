import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import type { Session } from '../lib/auth'
import { handleError } from '../lib/handle-error'
import type { AppEnv } from '../lib/require-session'
import { createChecksRoutes } from './checks'

const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const MISSING_ID = '3f0e8a52-6d0b-4f0e-9d55-0b7a4f1f2c11'
const input = {
  name: 'Create order',
  type: 'http',
  config: {
    method: 'POST',
    url: 'https://api.example.com/orders',
    headers: [{ name: 'X-Api-Key', value: 'test-key' }],
    body: { type: 'json', content: '{"sku":"a1"}' },
  },
  assertions: [{ source: 'status', operator: 'equals', value: 201 }],
  intervalSeconds: 30,
  timeoutMs: 5_000,
}

function createApp(session: Session | null) {
  return new Hono<AppEnv>()
    .use(async (c, next) => {
      c.set('session', session)
      await next()
    })
    .route('/api/checks', createChecksRoutes(db))
    .onError(handleError)
}

// The routes only look at the user's id.
const ownerApp = createApp({ user: { id: 'test-user' } } as Session)
const visitorApp = createApp(null)

async function request(method: string, path = '', body?: unknown, app = ownerApp) {
  const response = await app.request(`/api/checks${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) : null }
}

async function createCheck(overrides: object = {}) {
  const { status, body } = await request('POST', '', { ...input, ...overrides })
  expect(status).toBe(201)
  return body.check
}

beforeEach(async () => {
  await insertTestUser(db)
  await db.delete(schema.check)
})
afterAll(close)

test.each([
  ['GET', ''],
  ['POST', ''],
  ['GET', `/${MISSING_ID}`],
  ['PATCH', `/${MISSING_ID}`],
  ['DELETE', `/${MISSING_ID}`],
  ['GET', `/${MISSING_ID}/runs`],
  ['GET', `/${MISSING_ID}/runs/${MISSING_ID}`],
  ['GET', `/${MISSING_ID}/stats`],
])('%s %s needs a session', async (method, path) => {
  const body = method === 'POST' || method === 'PATCH' ? input : undefined
  expect(await request(method, path, body, visitorApp)).toEqual({
    status: 401,
    body: { error: 'Not signed in' },
  })
  expect(await db.$count(schema.check)).toBe(0)
})

test.each(['GET', 'PATCH', 'DELETE'])('%s answers 404 or 400 for a bad id', async (method) => {
  const body = method === 'PATCH' ? { isActive: false } : undefined
  expect(await request(method, `/${MISSING_ID}`, body)).toEqual({
    status: 404,
    body: { error: 'Check not found' },
  })
  const malformed = await request(method, '/not-a-uuid', body)
  expect(malformed.status).toBe(400)
  expect(malformed.body.issues[0].path).toBe('id')
})

describe('create', () => {
  test('stores the check with defaults and returns it', async () => {
    const check = await createCheck()
    expect(check).toMatchObject({ ...input, isActive: true })
    expect((await request('GET', `/${check.id}`)).body).toEqual({ check })
  })

  test('points at each invalid field and stores nothing', async () => {
    const { status, body } = await request('POST', '', {
      ...input,
      name: ' ',
      config: { ...input.config, url: 'nope' },
    })
    expect(status).toBe(400)
    expect(body.error).toBe('Invalid input')
    expect(body.issues).toEqual([
      { path: 'name', message: 'Enter a name' },
      { path: 'config.url', message: 'Enter a valid http or https URL' },
    ])
    expect(await db.$count(schema.check)).toBe(0)
  })

  test('answers malformed JSON with a JSON 400', async () => {
    const response = await ownerApp.request('/api/checks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{oops',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: 'Malformed JSON in request body',
      issues: [],
    })
  })
})

test('list returns every check, newest first', async () => {
  expect((await request('GET')).body).toEqual({ checks: [] })
  const first = await createCheck({ name: 'First' })
  const second = await createCheck({ name: 'Second' })
  expect(await request('GET')).toEqual({
    status: 200,
    body: {
      checks: [
        { ...second, lastRun: null },
        { ...first, lastRun: null },
      ],
    },
  })
})

describe('edit', () => {
  test('changes only the fields that were sent', async () => {
    const check = await createCheck()
    const { status, body } = await request('PATCH', `/${check.id}`, { isActive: false })
    expect(status).toBe(200)
    expect(body.check).toEqual({ ...check, isActive: false, updatedAt: expect.any(String) })
    expect(Date.parse(body.check.updatedAt)).toBeGreaterThan(Date.parse(check.updatedAt))

    // A later edit must not switch the check back on.
    const renamed = await request('PATCH', `/${check.id}`, { name: 'Renamed' })
    expect(renamed.body.check).toMatchObject({ name: 'Renamed', isActive: false })
  })

  test('replaces config as a whole', async () => {
    const check = await createCheck()
    const config = { method: 'GET', url: 'https://api.example.com/health' }
    const { body } = await request('PATCH', `/${check.id}`, { config })
    expect(body.check.config).toEqual({ ...config, headers: [], body: null })
  })

  test.each([
    ['a timeout longer than the stored interval', { timeoutMs: 30_001 }, 'timeoutMs'],
    ['an interval shorter than the stored timeout', { intervalSeconds: 10 }, 'timeoutMs'],
    [
      'HEAD with stored JSON assertions',
      { config: { method: 'HEAD', url: 'https://api.example.com' } },
      'assertions',
    ],
    ['an empty edit', {}, ''],
    ['a change of type', { type: 'http' }, ''],
  ])('rejects %s and changes nothing', async (_name, edit, path) => {
    const check = await createCheck({
      timeoutMs: 20_000,
      assertions: [{ source: 'json', path: '$.id', operator: 'equals', value: 1 }],
    })
    const { status, body } = await request('PATCH', `/${check.id}`, edit)
    expect(status).toBe(400)
    expect(body.issues.map((issue: { path: string }) => issue.path)).toEqual([path])
    expect((await request('GET', `/${check.id}`)).body).toEqual({ check })
  })
})

describe('edit and the next run', () => {
  const NEXT_RUN = '2030-01-01T00:00:00.000Z'

  async function createScheduledCheck(overrides: object = {}) {
    const { id } = await createCheck(overrides)
    await db.update(schema.check).set({ nextRunAt: new Date(NEXT_RUN) })
    return id
  }

  test.each([
    ['changing the interval', {}, { intervalSeconds: 60 }],
    ['resuming', { isActive: false }, { isActive: true }],
  ])('%s makes the check due now', async (_name, stored, edit) => {
    const id = await createScheduledCheck(stored)
    const before = Date.now()
    const { body } = await request('PATCH', `/${id}`, edit)
    const nextRunAt = Date.parse(body.check.nextRunAt)
    expect(nextRunAt).toBeGreaterThanOrEqual(before)
    expect(nextRunAt).toBeLessThanOrEqual(Date.now())
  })

  test.each([
    ['renaming', { name: 'Renamed' }],
    ['pausing', { isActive: false }],
    ['sending the same interval', { intervalSeconds: input.intervalSeconds }],
    ['sending active for an active check', { isActive: true }],
  ])('%s keeps the next run', async (_name, edit) => {
    const id = await createScheduledCheck()
    const { status, body } = await request('PATCH', `/${id}`, edit)
    expect(status).toBe(200)
    expect(body.check.nextRunAt).toBe(NEXT_RUN)
  })
})

describe('edit during an incident', () => {
  const NEXT_RUN = new Date('2030-01-01T00:00:00Z')

  async function createFailingCheck() {
    const { id } = await createCheck()
    await db.update(schema.check).set({ nextRunAt: NEXT_RUN }).where(eq(schema.check.id, id))
    const openedAt = new Date('2026-01-01T10:00:00Z')
    await db.insert(schema.incident).values({ checkId: id, startedAt: openedAt, openedAt })
    return id
  }

  async function readIncident(checkId: string) {
    const [found] = await db
      .select()
      .from(schema.incident)
      .where(eq(schema.incident.checkId, checkId))
    return found
  }

  test('pausing resolves only that check, and keeps the next run', async () => {
    const id = await createFailingCheck()
    const other = await createFailingCheck()
    const { body } = await request('PATCH', `/${id}`, { isActive: false })
    expect(body.check.nextRunAt).toBe(NEXT_RUN.toISOString())
    expect(await readIncident(id)).toMatchObject({
      resolvedAt: expect.any(Date),
      resolvedReason: 'check_paused',
    })
    expect(await readIncident(other)).toMatchObject({ resolvedAt: null })
  })

  test('another edit keeps it open and makes the check due now', async () => {
    const id = await createFailingCheck()
    const before = Date.now()
    const { body } = await request('PATCH', `/${id}`, { timeoutMs: 6_000 })
    const nextRunAt = Date.parse(body.check.nextRunAt)
    expect(nextRunAt).toBeGreaterThanOrEqual(before)
    expect(nextRunAt).toBeLessThanOrEqual(Date.now())
    expect(await readIncident(id)).toMatchObject({ resolvedAt: null, resolvedReason: null })
  })

  test('an invalid edit changes nothing', async () => {
    const id = await createFailingCheck()
    const { status } = await request('PATCH', `/${id}`, { isActive: false, timeoutMs: 30_001 })
    expect(status).toBe(400)
    expect(await readIncident(id)).toMatchObject({ resolvedAt: null })
  })
})

test('delete removes only that check', async () => {
  const kept = await createCheck()
  const removed = await createCheck()
  expect(await request('DELETE', `/${removed.id}`)).toEqual({ status: 204, body: null })
  expect((await request('GET', `/${removed.id}`)).status).toBe(404)
  expect((await request('GET')).body).toEqual({ checks: [{ ...kept, lastRun: null }] })
})

describe('runs', () => {
  const DUE_AT = new Date('2026-01-01T10:00:00Z')
  const minutesLater = (minutes: number) => new Date(DUE_AT.getTime() + minutes * 60_000)

  async function insertRuns(checkId: string, from: number, count: number) {
    const runs = Array.from({ length: count }, (_, index) => ({
      checkId,
      scheduledAt: minutesLater(from + index),
    }))
    return db.insert(schema.checkRun).values(runs).returning()
  }

  test('lists the newest first, without the large fields', async () => {
    const { id } = await createCheck()
    const other = await createCheck()
    await insertRuns(other.id, 0, 1)
    await db.insert(schema.checkRun).values([
      { checkId: id, scheduledAt: minutesLater(0) },
      {
        checkId: id,
        scheduledAt: minutesLater(1),
        status: 'failed',
        durationMs: 120,
        errorType: 'assertion',
        errorMessage: 'Expected a 2xx status, got 500',
        responseStatus: 500,
        responseBody: 'down',
      },
    ])

    const { status, body } = await request('GET', `/${id}/runs`)
    expect(status).toBe(200)
    expect(body).toEqual({
      hasMore: false,
      runs: [
        {
          id: expect.any(String),
          scheduledAt: minutesLater(1).toISOString(),
          status: 'failed',
          durationMs: 120,
          errorMessage: 'Expected a 2xx status, got 500',
          responseStatus: 500,
        },
        expect.objectContaining({
          scheduledAt: minutesLater(0).toISOString(),
          status: 'pending',
        }),
      ],
    })
  })

  test("the list has each check's last finished run", async () => {
    const passing = await createCheck({ name: 'Passing' })
    const failing = await createCheck({ name: 'Failing' })
    const unfinished = await createCheck({ name: 'Unfinished' })
    await db.insert(schema.checkRun).values([
      { checkId: passing.id, scheduledAt: minutesLater(1), status: 'passed' },
      { checkId: passing.id, scheduledAt: minutesLater(0), status: 'failed' },
      { checkId: passing.id, scheduledAt: minutesLater(2), status: 'running' },
      { checkId: passing.id, scheduledAt: minutesLater(3), status: 'pending' },
      { checkId: failing.id, scheduledAt: minutesLater(5), status: 'failed' },
      { checkId: unfinished.id, scheduledAt: minutesLater(6), status: 'pending' },
    ])

    expect((await request('GET')).body).toEqual({
      checks: [
        { ...unfinished, lastRun: null },
        {
          ...failing,
          lastRun: { status: 'failed', scheduledAt: minutesLater(5).toISOString() },
        },
        {
          ...passing,
          lastRun: { status: 'passed', scheduledAt: minutesLater(1).toISOString() },
        },
      ],
    })
  })

  test('paging shows every run once, even if one arrives in between', async () => {
    const { id } = await createCheck()
    const inserted = await insertRuns(id, 0, 120)

    const seen: string[] = []
    const pageSizes: number[] = []
    let query = ''
    for (let hasMore = true; hasMore;) {
      const { body } = await request('GET', `/${id}/runs${query}`)
      if (seen.length === 0) await insertRuns(id, 500, 1)
      seen.push(...body.runs.map((run: { id: string }) => run.id))
      pageSizes.push(body.runs.length)
      query = `?before=${body.runs.at(-1).scheduledAt}`
      hasMore = body.hasMore
    }
    expect(pageSizes).toEqual([50, 50, 20])
    expect(seen).toEqual(inserted.map((run) => run.id).reverse())
  })

  test('a full last page has no more', async () => {
    const { id } = await createCheck()
    await insertRuns(id, 0, 50)
    const { body } = await request('GET', `/${id}/runs`)
    expect(body.runs).toHaveLength(50)
    expect(body.hasMore).toBe(false)
  })

  test('can be limited to a period', async () => {
    const { id } = await createCheck()
    const runs = await insertRuns(id, 0, 5)
    const query = `from=${minutesLater(1).toISOString()}&before=${minutesLater(3).toISOString()}`
    const { body } = await request('GET', `/${id}/runs?${query}`)
    expect(body.runs.map((run: { id: string }) => run.id)).toEqual([runs[2]?.id, runs[1]?.id])
  })

  describe('stats', () => {
    beforeEach(() => {
      // Only the date: the database connection needs real timers.
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T10:47:00Z') })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    test('counts passed and failed runs per bar, oldest first', async () => {
      const { id } = await createCheck()
      const other = await createCheck()
      const run = (
        time: string,
        status: 'passed' | 'failed' | 'error' | 'pending',
        checkId = id,
      ) => ({
        checkId,
        scheduledAt: new Date(time),
        status,
      })
      await db.insert(schema.checkRun).values([
        // Just before the first bar.
        run('2025-12-31T10:59:59Z', 'failed'),
        run('2025-12-31T11:00:00Z', 'passed'),
        run('2026-01-01T10:29:59Z', 'failed'),
        run('2026-01-01T10:30:00Z', 'passed'),
        run('2026-01-01T10:31:00Z', 'passed'),
        run('2026-01-01T10:32:00Z', 'failed'),
        // Neither says anything about the API.
        run('2026-01-01T10:33:00Z', 'error'),
        run('2026-01-01T10:34:00Z', 'pending'),
        run('2026-01-01T10:30:00Z', 'failed', other.id),
      ])

      const { status, body } = await request('GET', `/${id}/stats?period=24h`)
      expect(status).toBe(200)
      expect(body.bars).toHaveLength(48)
      expect(body.bars[0]).toEqual({
        startsAt: '2025-12-31T11:00:00.000Z',
        endsAt: '2025-12-31T11:30:00.000Z',
        passed: 1,
        failed: 0,
      })
      expect(body.bars[1]).toMatchObject({ passed: 0, failed: 0 })
      expect(body.bars[46]).toMatchObject({ passed: 0, failed: 1 })
      expect(body.bars[47]).toEqual({
        startsAt: '2026-01-01T10:30:00.000Z',
        endsAt: '2026-01-01T11:00:00.000Z',
        passed: 2,
        failed: 1,
      })
    })

    test.each([
      ['7d', 42, '2025-12-25T12:00:00.000Z', '2026-01-01T12:00:00.000Z'],
      ['30d', 30, '2025-12-03T00:00:00.000Z', '2026-01-02T00:00:00.000Z'],
    ])('%s has %i bars', async (period, count, startsAt, endsAt) => {
      const { id } = await createCheck()
      const { bars } = (await request('GET', `/${id}/stats?period=${period}`)).body
      expect(bars).toHaveLength(count)
      expect(bars[0].startsAt).toBe(startsAt)
      expect(bars.at(-1).endsAt).toBe(endsAt)
    })

    test('response times cover only passed runs in the period', async () => {
      const { id } = await createCheck()
      const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000)
      await db.insert(schema.checkRun).values([
        // 1 to 100 ms.
        ...Array.from({ length: 100 }, (_, index) => ({
          checkId: id,
          scheduledAt: minutesAgo(index),
          status: 'passed' as const,
          durationMs: index + 1,
        })),
        { checkId: id, scheduledAt: minutesAgo(200), status: 'failed', durationMs: 10_000 },
        { checkId: id, scheduledAt: minutesAgo(2 * 24 * 60), status: 'passed', durationMs: 9_000 },
      ])
      const { body } = await request('GET', `/${id}/stats?period=24h`)
      expect(body.responseTimes).toEqual({ p50: 50, p95: 95, p99: 99 })
    })

    test('response times are null without passed runs', async () => {
      const { id } = await createCheck()
      const { body } = await request('GET', `/${id}/stats?period=24h`)
      expect(body.responseTimes).toEqual({ p50: null, p95: null, p99: null })
    })

    test('answers 404 for a missing check, and 400 for an unknown period', async () => {
      expect((await request('GET', `/${MISSING_ID}/stats?period=24h`)).status).toBe(404)
      expect((await request('GET', `/${MISSING_ID}/stats?period=1y`)).status).toBe(400)
    })
  })

  test('returns one run with everything', async () => {
    const { id: checkId } = await createCheck()
    const details = {
      responseHeaders: { 'content-type': 'text/plain' },
      responseBody: 'down',
      assertionResults: [
        { assertion: input.assertions[0], passed: false, actual: '500', error: null },
      ],
    }
    const [run] = await db
      .insert(schema.checkRun)
      .values({ checkId, scheduledAt: DUE_AT, status: 'failed', ...details } as never)
      .returning()

    const { status, body } = await request('GET', `/${checkId}/runs/${run?.id}`)
    expect(status).toBe(200)
    expect(body.run).toMatchObject({ id: run?.id, status: 'failed', ...details })
  })

  test('answers 404 for a missing check or run', async () => {
    const { id } = await createCheck()
    const other = await createCheck()
    const [otherRun] = await insertRuns(other.id, 0, 1)

    expect(await request('GET', `/${MISSING_ID}/runs`)).toEqual({
      status: 404,
      body: { error: 'Check not found' },
    })
    const runNotFound = { status: 404, body: { error: 'Run not found' } }
    expect(await request('GET', `/${id}/runs/${MISSING_ID}`)).toEqual(runNotFound)
    // A run is only found under its own check.
    expect(await request('GET', `/${id}/runs/${otherRun?.id}`)).toEqual(runNotFound)
  })

  test.each([
    ['/not-a-uuid/runs', 'id'],
    [`/${MISSING_ID}/runs/not-a-uuid`, 'runId'],
    [`/${MISSING_ID}/runs?before=yesterday`, 'before'],
    [`/${MISSING_ID}/runs?from=yesterday`, 'from'],
  ])('answers 400 for %s', async (path, field) => {
    const { status, body } = await request('GET', path)
    expect(status).toBe(400)
    expect(body.issues[0].path).toBe(field)
  })
})
