import { eq } from 'drizzle-orm'
import { afterAll, expect, test } from 'vite-plus/test'

import { createDb, schema, type Db } from '.'
import { insertTestUser, testDatabaseUrl } from './test-database'

const { check, checkRun } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const SCHEDULED_AT = new Date('2026-01-01T10:00:00Z')
const UNIQUE_VIOLATION = '23505'
const QUERY_CANCELED = '57014'

afterAll(close)

class Rollback extends Error {}

/** Other test files share this database and count its rows, so nothing here is ever committed. */
async function rolledBack(run: (tx: Tx) => Promise<void>) {
  try {
    await db.transaction(async (tx) => {
      await run(tx)
      throw new Rollback()
    })
  } catch (error) {
    if (!(error instanceof Rollback)) throw error
  }
}

async function insertCheck(tx: Tx) {
  const [created] = await tx
    .insert(check)
    .values({
      userId: await insertTestUser(tx),
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  return created
}

test('a new check is due immediately', () =>
  rolledBack(async (tx) => {
    const { nextRunAt, createdAt } = await insertCheck(tx)
    expect(nextRunAt).toEqual(createdAt)
  }))

test('a new run is pending', () =>
  rolledBack(async (tx) => {
    const { id: checkId } = await insertCheck(tx)
    const [run] = await tx
      .insert(checkRun)
      .values({ checkId, scheduledAt: SCHEDULED_AT })
      .returning()
    expect(run).toMatchObject({ checkId, scheduledAt: SCHEDULED_AT, status: 'pending' })
  }))

test('a run holds its result', () =>
  rolledBack(async (tx) => {
    const { id: checkId } = await insertCheck(tx)
    const result = {
      status: 'failed',
      startedAt: SCHEDULED_AT,
      finishedAt: new Date(SCHEDULED_AT.getTime() + 120),
      durationMs: 115,
      errorType: 'assertion',
      errorMessage: '1 of 1 assertions failed',
      responseStatus: 500,
      responseHeaders: { 'content-type': 'application/json' },
      responseBody: '{"error":"down"}',
      assertionResults: [
        {
          assertion: { source: 'status', operator: 'equals', value: 200 },
          passed: false,
          actual: '500',
          error: null,
        },
      ],
    } satisfies Partial<typeof checkRun.$inferInsert>
    const [run] = await tx
      .insert(checkRun)
      .values({ checkId, scheduledAt: SCHEDULED_AT, ...result })
      .returning()
    expect(run).toMatchObject(result)
  }))

test('a check has one run per scheduled time', () =>
  rolledBack(async (tx) => {
    const { id: checkId } = await insertCheck(tx)
    const run = { checkId, scheduledAt: SCHEDULED_AT }
    await tx.insert(checkRun).values(run)

    // The nested transaction keeps the outer one usable after the error.
    const duplicate = tx.transaction((nested) => nested.insert(checkRun).values(run))
    await expect(duplicate).rejects.toMatchObject({ cause: { code: UNIQUE_VIOLATION } })
    expect(await tx.$count(checkRun, eq(checkRun.checkId, checkId))).toBe(1)
  }))

test('different checks can run at the same time', () =>
  rolledBack(async (tx) => {
    const first = await insertCheck(tx)
    const second = await insertCheck(tx)
    const runs = await tx
      .insert(checkRun)
      .values([first, second].map(({ id }) => ({ checkId: id, scheduledAt: SCHEDULED_AT })))
      .returning()
    expect(runs).toHaveLength(2)
  }))

test('deleting a check deletes its runs', () =>
  rolledBack(async (tx) => {
    const { id: checkId } = await insertCheck(tx)
    await tx.insert(checkRun).values({ checkId, scheduledAt: SCHEDULED_AT })
    await tx.delete(check).where(eq(check.id, checkId))
    expect(await tx.$count(checkRun, eq(checkRun.checkId, checkId))).toBe(0)
  }))

test('a query over the time limit is cancelled, and the connection still works', async () => {
  const limited = createDb(testDatabaseUrl(), { max: 1, statementTimeoutMs: 100 })
  try {
    await expect(limited.sql`select pg_sleep(2)`).rejects.toMatchObject({ code: QUERY_CANCELED })
    expect(await limited.sql`select 1 as ok`).toEqual([{ ok: 1 }])
  } finally {
    await limited.close()
  }
})
