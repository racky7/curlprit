import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import type { Assertion } from '@curlprit/db/checks'
import type { Evidence } from '@curlprit/db/evidence'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import { buildEvidence } from './build-evidence'

const { check, checkRun, evidence, incident } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 5 })

const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)

let checkId: string

async function insertCheck(overrides: Partial<typeof check.$inferInsert> = {}, path = '/orders') {
  const [created] = await db
    .insert(check)
    .values({
      userId: await insertTestUser(db),
      name: 'Orders',
      config: { method: 'GET', url: `https://api.example.com${path}`, headers: [], body: null },
      intervalSeconds: 60,
      createdAt: minute(-10_000),
      updatedAt: minute(-10_000),
      ...overrides,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  return created.id
}

type NewRun = Omit<typeof checkRun.$inferInsert, 'checkId' | 'scheduledAt'>

async function insertRun(minutes: number, values: NewRun, id = checkId) {
  const scheduledAt = minute(minutes)
  const [created] = await db
    .insert(checkRun)
    .values({ checkId: id, scheduledAt, startedAt: scheduledAt, ...values })
    .returning()
  if (!created) throw new Error('Insert returned no run')
  return created.id
}
const passed = (values: NewRun = {}): NewRun => ({
  status: 'passed',
  responseStatus: 200,
  durationMs: 100,
  ...values,
})
const failed = (values: NewRun = {}): NewRun => ({
  status: 'failed',
  errorType: 'assertion',
  responseStatus: 500,
  durationMs: 100,
  ...values,
})

/** An incident that started at minute 0 and opened at minute 1.5. */
async function openIncident() {
  const [opened] = await db
    .insert(incident)
    .values({ checkId, startedAt: minute(0), openedAt: minute(1.5) })
    .returning()
  if (!opened) throw new Error('Insert returned no incident')
  return opened.id
}

/** Builds and reads the evidence of a new incident. */
async function build() {
  const incidentId = await openIncident()
  await buildEvidence(db, incidentId)
  const rows = await db
    .select()
    .from(evidence)
    .where(eq(evidence.incidentId, incidentId))
    .orderBy(evidence.number)
  return rows.map(({ content }) => content)
}
async function buildOne<K extends Evidence['kind']>(kind: K) {
  return (await build()).find((item): item is Extract<Evidence, { kind: K }> => item.kind === kind)
}

beforeEach(async () => {
  await db.delete(check)
  checkId = await insertCheck()
})
afterAll(async () => {
  await db.delete(check)
  await close()
})

test('is numbered from 1 and saved once, however often it is built', async () => {
  await insertRun(-2, passed({ responseBody: '{"id":1}' }))
  await insertRun(-1, passed({ responseBody: '{"id":1}' }))
  await insertRun(0, failed())
  await insertRun(1, failed({ responseBody: '{}' }))
  const incidentId = await openIncident()

  expect(await buildEvidence(db, incidentId)).toBe(2)
  expect(await buildEvidence(db, incidentId)).toBe(0)
  expect(await db.select().from(evidence).orderBy(evidence.number)).toMatchObject([
    { number: 1, content: { kind: 'outcome' } },
    { number: 2, content: { kind: 'fields', changes: [{ name: '$.id' }] } },
  ])
})

test('is nothing for an incident deleted with its check', async () => {
  expect(await buildEvidence(db, crypto.randomUUID())).toBe(0)
})

describe('the compared runs', () => {
  test('are the newest failure and the newest pass before it', async () => {
    await insertRun(-1, passed())
    await insertRun(0, failed({ errorMessage: 'first' }))
    const lastPassId = await insertRun(0.5, passed())
    const failedId = await insertRun(1, failed({ errorMessage: 'second' }))
    // Not this one, which is another check's.
    await insertRun(0.7, passed(), await insertCheck({ isActive: false }))
    expect(await buildOne('outcome')).toMatchObject({
      runId: failedId,
      errorMessage: 'second',
      lastPass: { runId: lastPassId, scheduledAt: minute(0.5).toISOString() },
    })
  })

  test('go back 5 passes, so what comes and goes is not a change', async () => {
    const withNote = { responseBody: '{"note":"x"}' }
    const without = { responseBody: '{}' }
    await insertRun(-5, passed(without))
    for (const minutes of [-4, -3, -2, -1]) await insertRun(minutes, passed(withNote))
    await insertRun(1, failed(without))
    expect(await buildOne('fields')).toBeUndefined()
  })
})

test('a check that never passed has nothing to compare with', async () => {
  await insertRun(1, failed({ responseBody: '{"id":1}', responseHeaders: { a: '1' } }))
  expect(await build()).toMatchObject([{ kind: 'outcome', lastPass: null }])
})

test('failed assertions have their value now and when the check last passed', async () => {
  const idIs = (value: number): Assertion => ({
    source: 'json',
    path: '$.id',
    operator: 'equals',
    value,
  })
  const failure = { assertion: idIs(5), passed: false, actual: '7', error: null }
  const isNew = { ...failure, assertion: idIs(6) }
  const success = { ...failure, passed: true }
  await insertRun(-1, passed({ assertionResults: [{ ...success, actual: '5' }] }))
  await insertRun(1, failed({ assertionResults: [failure, isNew, success] }))
  expect(await buildOne('assertions')).toEqual({
    kind: 'assertions',
    failed: [
      { assertion: idIs(5), actual: '7', error: null, previous: '5' },
      { assertion: idIs(6), actual: '7', error: null, previous: null },
    ],
  })
})

/** Builds the evidence of a new check that passed with `passes`, newest first, and then failed. */
async function buildChanges(kind: 'fields' | 'headers', failure: NewRun, passes: NewRun[]) {
  checkId = await insertCheck()
  for (const [index, pass] of passes.entries()) await insertRun(-1 - index, passed(pass))
  await insertRun(1, failed(failure))
  return (await buildOne(kind))?.changes ?? []
}

describe('headers', () => {
  const changes = (now: Record<string, string>, ...passes: Record<string, string>[]) =>
    buildChanges(
      'headers',
      { responseHeaders: now },
      passes.map((responseHeaders) => ({ responseHeaders })),
    )

  test('are changed, removed or added', async () => {
    const before = { via: 'cdn', server: 'nginx', 'x-version': '1' }
    const now = { via: 'cdn', 'x-version': '2', 'retry-after': '30' }
    expect(await changes(now, before, before)).toEqual([
      { name: 'server', before: 'nginx', after: null },
      { name: 'x-version', before: '1', after: '2' },
      { name: 'retry-after', before: null, after: '30' },
    ])
  })

  test('that differ between passes, or are only sometimes there, are not a change', async () => {
    const passes: Record<string, string>[] = [{ date: '10:00' }, { date: '10:01', age: '5' }]
    expect(await changes({ date: '10:02' }, ...passes)).toEqual([])
    expect(await changes({ date: '10:02', age: '9' }, ...passes)).toEqual([])
  })

  test('need 2 passes, as one cannot show what stays the same', async () => {
    expect(await changes({ date: '10:01' }, { date: '10:00' })).toEqual([])
  })
})

describe('fields', () => {
  /** After two passes that got `before` back. */
  const changes = (now: unknown, before: unknown, alsoBefore = before) =>
    buildChanges(
      'fields',
      { responseBody: JSON.stringify(now) },
      [before, alsoBefore].map((body) => ({ responseBody: JSON.stringify(body) })),
    )

  test('are removed, added or have another type, whatever their value', async () => {
    const before = { id: 1, name: 'x', age: 5 }
    expect(await changes({ userId: 1, name: null, age: 6 }, before)).toEqual([
      { name: '$.id', before: 'number', after: null },
      { name: '$.name', before: 'string', after: 'null' },
      { name: '$.userId', before: null, after: 'number' },
    ])
  })

  test('that come and go between passes are not a change', async () => {
    expect(await changes({ id: 1 }, { id: 1 }, { id: 1, note: 'x' })).toEqual([])
    expect(await changes({ id: null }, { id: null }, { id: 1 })).toEqual([])
  })

  test('are only named at the top of what changed', async () => {
    const nested = { data: { user: { id: 1 } }, database: 1 }
    expect(await changes({}, nested)).toMatchObject([{ name: '$.data' }, { name: '$.database' }])
    expect(await changes([1], nested)).toEqual([{ name: '$', before: 'object', after: 'array' }])
  })

  test('of the items in a list are one field, with every type they have', async () => {
    const before = { items: [{ id: 1 }, { id: null }] }
    expect(await changes({ items: [{ id: 'x' }] }, before)).toEqual([
      { name: '$.items[*].id', before: 'null or number', after: 'string' },
    ])
    expect(await changes({ items: [] }, before)).toEqual([
      { name: '$.items[*]', before: 'object', after: null },
    ])
  })

  test('are not compared if a body is not JSON', async () => {
    const json = { responseBody: '{"id":1}' }
    const html = { responseBody: '<h1>Error</h1>' }
    expect(await buildChanges('fields', html, [json, json])).toEqual([])
    expect(await buildChanges('fields', json, [html, html])).toEqual([])
  })
})

describe('an edit of the check', () => {
  test.each([
    ['after it last passed', 0.5, { kind: 'check_edit', editedAt: minute(0.5).toISOString() }],
    ['before it last passed', -2, undefined],
    // It can't have caused the failure.
    ['after the failed run', 1.7, undefined],
  ])('%s', async (_, editedAtMinute, expected) => {
    await insertRun(-1, passed())
    await insertRun(1, failed())
    await db
      .update(check)
      .set({ updatedAt: minute(editedAtMinute) })
      .where(eq(check.id, checkId))
    expect(await buildOne('check_edit')).toEqual(expected)
  })
})

describe('the response time', () => {
  /** One pass a minute before the incident: 10, 20, 30… milliseconds. */
  async function insertPasses(count: number) {
    for (let i = 1; i <= count; i++) await insertRun(-i, passed({ durationMs: i * 10 }))
  }

  test('is compared with the passes of the 24 hours before', async () => {
    await insertPasses(20)
    await insertRun(-25 * 60, passed({ durationMs: 60_000 }))
    await insertRun(1, failed({ durationMs: 570 }))
    expect(await buildOne('response_time')).toEqual({
      kind: 'response_time',
      durationMs: 570,
      p50Ms: 100,
      p95Ms: 190,
      passCount: 20,
      isSlow: false,
    })
  })

  test('is slow above 3 times the 95th percentile, also for a timeout', async () => {
    await insertPasses(20)
    await insertRun(1, failed({ durationMs: 571, errorType: 'timeout', responseStatus: null }))
    expect(await buildOne('response_time')).toMatchObject({ isSlow: true })
  })

  test('is left out after fewer than 10 passes', async () => {
    await insertPasses(9)
    await insertRun(1, failed())
    expect(await buildOne('response_time')).toBeUndefined()
  })

  test('is left out if there was no response to time', async () => {
    await insertPasses(10)
    await insertRun(1, failed({ errorType: 'dns', responseStatus: null }))
    expect(await buildOne('response_time')).toBeUndefined()
  })
})

describe('other checks', () => {
  beforeEach(() => insertRun(1, failed()))

  test('say how they do now, and whether they call the same host', async () => {
    const failing = await insertCheck({ name: 'A' }, '/payments')
    await insertRun(-1, passed(), failing)
    await insertRun(0.5, failed(), failing)
    // Curlprit's own problems say nothing about the API.
    await insertRun(1, { status: 'error' }, failing)
    const passing = await insertCheck({ name: 'B' }, '/users')
    await insertRun(1, passed(), passing)
    // This pass is from before the incident.
    const notRun = await insertCheck({ name: 'C' }, '/slow')
    await insertRun(-1, passed(), notRun)
    const config = { method: 'GET' as const, headers: [], body: null }
    const otherHost = await insertCheck({
      name: 'D',
      config: { ...config, url: 'https://api.example.com:8080/' },
    })

    expect(await buildOne('other_checks')).toEqual({
      kind: 'other_checks',
      host: 'api.example.com',
      checks: [
        { id: failing, name: 'A', isSameHost: true, status: 'failing' },
        { id: passing, name: 'B', isSameHost: true, status: 'passing' },
        { id: notRun, name: 'C', isSameHost: true, status: 'not_run' },
        { id: otherHost, name: 'D', isSameHost: false, status: 'not_run' },
      ],
    })
  })

  test('leave out paused ones', async () => {
    await insertRun(1, failed(), await insertCheck({ isActive: false }))
    expect(await buildOne('other_checks')).toBeUndefined()
  })

  test("never include another user's", async () => {
    const userId = await insertTestUser(db, 'someone-else')
    await insertRun(1, failed(), await insertCheck({ userId, name: 'Private' }))
    expect(await buildOne('other_checks')).toBeUndefined()
  })
})
