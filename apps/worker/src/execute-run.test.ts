import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import { DrizzleQueryError, eq } from 'drizzle-orm'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from 'vite-plus/test'

import { createDb, schema, type Db } from '@curlprit/db'
import type { Assertion } from '@curlprit/db/checks'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import { executeRun } from './execute-run'
import type { JobQueue } from './queues'

const { check, checkRun, incident } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 5 })
const logger = { info: vi.fn(), error: vi.fn() }
const queue = { insert: vi.fn<JobQueue['insert']>(async () => null) }

type Handler = (request: IncomingMessage, response: ServerResponse) => void
let handler: Handler
let requestCount = 0
let server: Server
let url: string

beforeAll(async () => {
  server = createServer((request, response) => {
    requestCount += 1
    handler(request, response)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
beforeEach(async () => {
  await db.delete(check)
  requestCount = 0
  handler = (_, response) => response.end('ok')
})
afterEach(() => vi.clearAllMocks())
afterAll(async () => {
  await db.delete(check)
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await close()
})

const DUE_AT = new Date('2026-01-01T10:00:00Z')
const statusIs = (value: number): Assertion => ({ source: 'status', operator: 'equals', value })

async function insertCheck(overrides: Partial<typeof check.$inferInsert> = {}) {
  const [created] = await db
    .insert(check)
    .values({
      userId: await insertTestUser(db),
      name: 'Health check',
      config: { method: 'GET', url, headers: [], body: null },
      intervalSeconds: 60,
      ...overrides,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  return created
}

async function insertRun(checkId: string, minute = 0) {
  const scheduledAt = new Date(DUE_AT.getTime() + minute * 60_000)
  const [created] = await db.insert(checkRun).values({ checkId, scheduledAt }).returning()
  if (!created) throw new Error('Insert returned no run')
  return created.id
}

async function readRun(id: string) {
  const [found] = await db.select().from(checkRun).where(eq(checkRun.id, id))
  if (!found) throw new Error('Run not found')
  return found
}

/** Runs a new check once. */
async function runCheck(overrides: Partial<typeof check.$inferInsert> = {}) {
  const { id } = await insertCheck(overrides)
  const runId = await insertRun(id)
  await executeRun(db, runId, logger, queue)
  return readRun(runId)
}

describe('the saved result', () => {
  test('of a passed run', async () => {
    handler = (_, response) => {
      response.setHeader('X-Region', 'eu')
      setTimeout(() => response.end('{"id":5}'), 50)
    }
    const run = await runCheck({ assertions: [statusIs(200)] })
    expect(run).toMatchObject({
      status: 'passed',
      errorType: null,
      errorMessage: null,
      responseStatus: 200,
      responseHeaders: { 'x-region': 'eu' },
      // Only failed runs keep their body.
      responseBody: null,
      assertionResults: [{ assertion: statusIs(200), passed: true, actual: '200', error: null }],
    })
    expect(run.durationMs).toBeGreaterThanOrEqual(45)
    expect(run.startedAt?.getTime()).toBeLessThanOrEqual(run.finishedAt?.getTime() ?? 0)
  })

  test('of a failed assertion', async () => {
    const run = await runCheck({ assertions: [statusIs(200), statusIs(201)] })
    expect(run).toMatchObject({
      status: 'failed',
      errorType: 'assertion',
      errorMessage: '1 of 2 assertions failed',
      responseBody: 'ok',
      assertionResults: [{ passed: true }, { passed: false, actual: '200' }],
    })
  })

  test('of a non-2xx status without assertions', async () => {
    handler = (_, response) => response.writeHead(500).end('down')
    expect(await runCheck()).toMatchObject({
      status: 'failed',
      errorType: 'assertion',
      errorMessage: 'Expected a 2xx status, got 500',
      responseStatus: 500,
      responseBody: 'down',
      assertionResults: [],
    })
  })

  test('of a timeout', async () => {
    handler = () => {}
    const run = await runCheck({ timeoutMs: 1_000, assertions: [statusIs(200)] })
    expect(run).toMatchObject({
      status: 'failed',
      errorType: 'timeout',
      errorMessage: 'No complete response within 1000 ms',
      responseStatus: null,
      responseHeaders: null,
      responseBody: null,
      assertionResults: null,
    })
    expect(run.durationMs).toBeGreaterThanOrEqual(990)
    expect(run.finishedAt).not.toBeNull()
  })

  test('holds the first 16 KB of the body, without a broken last character', async () => {
    handler = (_, response) => response.writeHead(500).end(`a${'é'.repeat(20_000)}`)
    const { responseBody } = await runCheck()
    // "é" takes 2 bytes, so 16,384 bytes end halfway through one.
    expect(responseBody).toBe(`a${'é'.repeat(8_191)}`)
  })

  test('has the field names and types of the whole body, also for a passed run', async () => {
    // The last field is far beyond the 16 KB of the body that is kept.
    handler = (_, response) => response.end(JSON.stringify({ text: 'x'.repeat(50_000), last: 1 }))
    const responseFields = { $: ['object'], '$.text': ['string'], '$.last': ['number'] }
    expect(await runCheck()).toMatchObject({ status: 'passed', responseFields })
    expect(await runCheck({ assertions: [statusIs(201)] })).toMatchObject({
      status: 'failed',
      responseFields,
    })
  })

  test('has no field names if the body is not JSON or did not arrive in full', async () => {
    expect((await runCheck()).responseFields).toBeNull()
    handler = (_, response) => response.writeHead(200).write('{"id":1}')
    expect(await runCheck({ timeoutMs: 1_000 })).toMatchObject({
      errorType: 'timeout',
      responseBody: '{"id":1}',
      responseFields: null,
    })
  })

  test('leaves out NUL characters, which Postgres cannot store', async () => {
    handler = (_, response) => response.end('{"a":"x\\u0000y"}\0')
    const run = await runCheck({
      assertions: [{ source: 'json', path: '$.a', operator: 'equals', value: 'x' }],
    })
    expect(run).toMatchObject({ status: 'failed', responseBody: '{"a":"x\\u0000y"}' })
  })
})

describe('incidents', () => {
  test('open and resolve as runs finish', async () => {
    const { id: checkId } = await insertCheck()
    // Due after any incident resolved in this test, so every run counts.
    const minutesFromNow = (Date.now() - DUE_AT.getTime()) / 60_000
    const runNext = async (minute: number, status: number) => {
      handler = (_, response) => response.writeHead(status).end()
      await executeRun(db, await insertRun(checkId, minutesFromNow + minute), logger, queue)
    }

    await runNext(1, 500)
    expect(await db.$count(incident)).toBe(0)
    await runNext(2, 500)
    expect(await db.select().from(incident)).toMatchObject([{ checkId, resolvedAt: null }])
    expect(queue.insert).toHaveBeenCalledOnce()
    await runNext(3, 200)
    await runNext(4, 200)
    expect(await db.select().from(incident)).toMatchObject([{ resolvedReason: 'recovered' }])

    const messages = logger.info.mock.calls.map(([, message]) => message)
    expect(messages.filter((message) => message !== 'run finished')).toEqual([
      'incident opened',
      'incident resolved',
    ])
  })

  test('a failed evaluation keeps the result', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    const brokenDb = new Proxy(db, {
      get(target, key, receiver) {
        if (key === 'transaction') throw new Error('connection lost')
        return Reflect.get(target, key, receiver)
      },
    })
    await executeRun(brokenDb, runId, logger, queue)
    expect((await readRun(runId)).status).toBe('passed')
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ runId, checkId: id }),
      'incident evaluation failed',
    )
  })
})

describe('claiming', () => {
  test('two workers with the same run call the API once', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    await Promise.all([executeRun(db, runId, logger, queue), executeRun(db, runId, logger, queue)])
    expect(requestCount).toBe(1)
    expect((await readRun(runId)).status).toBe('passed')
  })

  test('a finished or deleted run does nothing', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    await db.update(checkRun).set({ status: 'error' }).where(eq(checkRun.id, runId))
    await executeRun(db, runId, logger, queue)
    await executeRun(db, crypto.randomUUID(), logger, queue)
    expect(requestCount).toBe(0)
    expect((await readRun(runId)).status).toBe('error')
    expect(logger.error).not.toHaveBeenCalled()
  })

  test('a run closed during its request is not overwritten', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    handler = async (_, response) => {
      await db.update(checkRun).set({ status: 'error' }).where(eq(checkRun.id, runId))
      response.end('late')
    }
    await executeRun(db, runId, logger, queue)
    expect(await readRun(runId)).toMatchObject({ status: 'error', responseBody: null })
  })
})

describe('a problem of ours', () => {
  test('is saved as an error', async () => {
    const headers = [{ name: 'X-Name', value: '✓' }]
    const run = await runCheck({ config: { method: 'GET', url, headers, body: null } })
    expect(run).toMatchObject({
      status: 'error',
      errorType: 'internal',
      errorMessage: 'Something went wrong in Curlprit',
      responseStatus: null,
    })
    expect(run.finishedAt).not.toBeNull()
    expect(logger.error).toHaveBeenCalledOnce()
  })

  /** Drizzle puts the query's values, such as a response body, in its error message. */
  const queryError = () =>
    new DrizzleQueryError('update check_run', ['secret body'], new Error('connection lost'))

  /** Fails the numbered updates: 1 claims the run, 2 saves its result and 3 records an error. */
  function dbFailingUpdates(...failing: number[]): Db {
    let count = 0
    return new Proxy(db, {
      get(target, key, receiver) {
        if (key === 'update' && failing.includes(++count)) throw queryError()
        return Reflect.get(target, key, receiver)
      },
    })
  }

  test('while saving is logged without the values', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    await executeRun(dbFailingUpdates(2), runId, logger, queue)
    expect((await readRun(runId)).status).toBe('error')
    const [{ err }] = logger.error.mock.calls[0] as [{ err: Error }]
    expect(err.message).toBe('connection lost')
  })

  test('throws when the run cannot be claimed or closed', async () => {
    const { id } = await insertCheck()
    const runId = await insertRun(id)
    await expect(executeRun(dbFailingUpdates(1, 2), runId, logger, queue)).rejects.toThrow()
    expect((await readRun(runId)).status).toBe('pending')
    expect(logger.error).toHaveBeenCalledOnce()
  })
})
