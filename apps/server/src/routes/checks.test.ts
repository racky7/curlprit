import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, test } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { testDatabaseUrl } from '@curlprit/db/test-database'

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

// The routes only look at whether there is a session.
const ownerApp = createApp({ user: { id: 'owner' } } as Session)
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
  await db.delete(schema.check)
})
afterAll(close)

test.each([
  ['GET', ''],
  ['POST', ''],
  ['GET', `/${MISSING_ID}`],
  ['PATCH', `/${MISSING_ID}`],
  ['DELETE', `/${MISSING_ID}`],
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
  expect(await request('GET')).toEqual({ status: 200, body: { checks: [second, first] } })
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

test('delete removes only that check', async () => {
  const kept = await createCheck()
  const removed = await createCheck()
  expect(await request('DELETE', `/${removed.id}`)).toEqual({ status: 204, body: null })
  expect((await request('GET', `/${removed.id}`)).status).toBe(404)
  expect((await request('GET')).body).toEqual({ checks: [kept] })
})
