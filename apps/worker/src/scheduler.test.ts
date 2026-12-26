import { eq } from 'drizzle-orm'
import { PgBoss } from 'pg-boss'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createDb, schema, type Db } from '@curlprit/db'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import { QUEUES, setUpQueues, type RunCheckJob } from './queues'
import { closeStuckRuns, scheduleDueChecks, startScheduler } from './scheduler'

const { check, checkRun } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 5 })
const boss = new PgBoss({
  connectionString: testDatabaseUrl(),
  schema: 'pgboss',
  supervise: false,
  schedule: false,
})

const NOW = new Date('2026-01-01T10:00:00Z')
const secondsFromNow = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

let userId: string

beforeAll(async () => {
  userId = await insertTestUser(db)
  await boss.start()
  await setUpQueues(boss)
})
beforeEach(async () => {
  await db.delete(check)
  await boss.deleteAllJobs(QUEUES.runCheck)
})
afterAll(async () => {
  await db.delete(check)
  await boss.stop()
  await close()
})

type NewCheck = typeof check.$inferInsert

function newCheck(overrides: Partial<NewCheck> = {}): NewCheck {
  return {
    userId,
    name: 'Health check',
    config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
    intervalSeconds: 30,
    nextRunAt: NOW,
    ...overrides,
  }
}

async function insertCheck(overrides: Partial<NewCheck> = {}) {
  const [created] = await db.insert(check).values(newCheck(overrides)).returning()
  if (!created) throw new Error('Insert returned no check')
  return created
}

async function readCheck(id: string) {
  const [found] = await db.select().from(check).where(eq(check.id, id))
  if (!found) throw new Error('Check not found')
  return found
}

async function queuedRunIds() {
  const jobs = await boss.fetch<RunCheckJob>(QUEUES.runCheck, { batchSize: 100 })
  return jobs.map((job) => job.data.runId)
}

describe('scheduleDueChecks', () => {
  test('gives a due check a pending run, a job and a later next run', async () => {
    const { id: checkId } = await insertCheck()

    expect(await scheduleDueChecks(db, boss, NOW)).toBe(1)

    const runs = await db.select().from(checkRun)
    expect(runs).toHaveLength(1)
    expect(runs).toMatchObject([{ checkId, scheduledAt: NOW, status: 'pending' }])
    expect(await queuedRunIds()).toEqual(runs.map((run) => run.id))
    expect((await readCheck(checkId)).nextRunAt).toEqual(secondsFromNow(30))
  })

  test('skips checks that are paused or not due yet', async () => {
    await insertCheck({ nextRunAt: secondsFromNow(1) })
    await insertCheck({ isActive: false })

    expect(await scheduleDueChecks(db, boss, NOW)).toBe(0)
    expect(await db.$count(checkRun)).toBe(0)
  })

  test('a late tick does not shift the schedule', async () => {
    const { id } = await insertCheck({ nextRunAt: secondsFromNow(-3) })
    await scheduleDueChecks(db, boss, NOW)
    expect((await readCheck(id)).nextRunAt).toEqual(secondsFromNow(27))
  })

  test('runs once after downtime instead of catching up', async () => {
    const { id } = await insertCheck({ nextRunAt: secondsFromNow(-605) })

    expect(await scheduleDueChecks(db, boss, NOW)).toBe(1)
    expect(await scheduleDueChecks(db, boss, NOW)).toBe(0)
    expect((await readCheck(id)).nextRunAt).toEqual(secondsFromNow(25))
  })

  test('changes nothing if the run cannot be queued', async () => {
    const { id } = await insertCheck()
    const brokenBoss = { insert: () => Promise.reject(new Error('Queue is down')) }

    await expect(scheduleDueChecks(db, brokenBoss, NOW)).rejects.toThrow('Queue is down')
    expect(await db.$count(checkRun)).toBe(0)
    expect((await readCheck(id)).nextRunAt).toEqual(NOW)
  })

  test('queues nothing if the transaction fails after queueing', async () => {
    await insertCheck()
    const failsAfterInsert: Pick<PgBoss, 'insert'> = {
      insert: async (...args) => {
        await boss.insert(...args)
        throw new Error('Connection lost')
      },
    }

    await expect(scheduleDueChecks(db, failsAfterInsert, NOW)).rejects.toThrow('Connection lost')
    expect(await queuedRunIds()).toEqual([])
  })

  test('schedulers ticking together never create duplicates', async () => {
    await db.insert(check).values(Array.from({ length: 20 }, () => newCheck()))

    const created = await Promise.all([1, 2, 3].map(() => scheduleDueChecks(db, boss, NOW)))

    expect(created.reduce((total, count) => total + count, 0)).toBe(20)
    const runs = await db.select().from(checkRun)
    expect(new Set(runs.map((run) => run.checkId)).size).toBe(20)
    expect((await queuedRunIds()).toSorted()).toEqual(runs.map((run) => run.id).toSorted())
  })

  test('does not count as an edit to the check', async () => {
    const { id, updatedAt } = await insertCheck()
    await scheduleDueChecks(db, boss, NOW)
    expect((await readCheck(id)).updatedAt).toEqual(updatedAt)
  })
})

describe('closeStuckRuns', () => {
  /** Inserts a run, closes the stuck ones at `NOW`, and returns what became of it. */
  async function closeAround(run: Partial<typeof checkRun.$inferInsert>) {
    const { id: checkId } = await insertCheck()
    await db.insert(checkRun).values({ checkId, scheduledAt: NOW, createdAt: NOW, ...run })
    const count = await closeStuckRuns(db, NOW)
    const [after] = await db.select().from(checkRun)
    return { count, run: after }
  }

  test('closes a run whose worker never finished it', async () => {
    expect(await closeAround({ status: 'running', startedAt: secondsFromNow(-61) })).toMatchObject({
      count: 1,
      run: { status: 'error', errorType: 'worker_lost', finishedAt: NOW },
    })
  })

  test('closes a run that no worker started', async () => {
    expect(await closeAround({ createdAt: secondsFromNow(-301) })).toMatchObject({
      count: 1,
      run: { status: 'error', errorType: 'never_started', finishedAt: NOW },
    })
  })

  test.each([
    ['still has time to finish', { status: 'running', startedAt: secondsFromNow(-59) }],
    ['is still waiting its turn', { createdAt: secondsFromNow(-299) }],
    // After downtime, a run is created long after it was due.
    ['was due long ago but only just created', { scheduledAt: secondsFromNow(-3600) }],
    [
      'waited long but is running now',
      { status: 'running', createdAt: secondsFromNow(-3600), startedAt: secondsFromNow(-1) },
    ],
    [
      'already finished',
      { status: 'passed', createdAt: secondsFromNow(-3600), startedAt: secondsFromNow(-3600) },
    ],
  ] as const)('leaves a run that %s', async (_, run) => {
    const result = await closeAround(run)
    expect(result.count).toBe(0)
    expect(result.run).toMatchObject({ ...run, finishedAt: null, errorType: null })
  })
})

describe('startScheduler', () => {
  const logger = { info: vi.fn(), error: vi.fn() }
  beforeEach(() => vi.clearAllMocks())

  /** Runs `tick` in place of the real transaction, so tests control how long a tick takes. */
  function start(tick: () => Promise<number>) {
    const fakeDb = { update: db.update.bind(db), transaction: tick } as unknown as Db
    return startScheduler(fakeDb, boss, { tickSeconds: 0.01, logger })
  }
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  test('a slow tick never overlaps the next one', async () => {
    let active = 0
    let mostActive = 0
    const tick = vi.fn(async () => {
      mostActive = Math.max(mostActive, ++active)
      await wait(30)
      active--
      return 0
    })

    const scheduler = start(tick)
    await vi.waitFor(() => expect(tick.mock.calls.length).toBeGreaterThanOrEqual(3))
    await scheduler.stop()
    expect(mostActive).toBe(1)
  })

  test('logs a failed tick and carries on', async () => {
    const error = new Error('Database is down')
    const tick = vi.fn(async () => 2).mockRejectedValueOnce(error)

    const scheduler = start(tick)
    await vi.waitFor(() => expect(logger.info).toHaveBeenCalledWith({ count: 2 }, 'runs scheduled'))
    await scheduler.stop()
    expect(logger.error).toHaveBeenCalledExactlyOnceWith({ err: error }, 'scheduler tick failed')
  })

  test('stop waits for the current tick and starts no more', async () => {
    let finished = false
    const tick = vi.fn(async () => {
      await wait(30)
      finished = true
      return 0
    })

    await start(tick).stop()
    expect(finished).toBe(true)
    await wait(30)
    expect(tick).toHaveBeenCalledTimes(1)
  })

  test('stop does not sit out the wait between ticks', async () => {
    const tick = vi.fn(async () => 1)
    const fakeDb = { update: db.update.bind(db), transaction: tick } as unknown as Db
    const scheduler = startScheduler(fakeDb, boss, { tickSeconds: 60, logger })
    await vi.waitFor(() => expect(logger.info).toHaveBeenCalled())
    await scheduler.stop()
    expect(tick).toHaveBeenCalledTimes(1)
  })

  test('a tick closes stuck runs and still schedules due checks', async () => {
    const { id: checkId } = await insertCheck()
    // Real time, because the scheduler reads the clock itself.
    const startedAt = new Date(Date.now() - 61_000)
    await db
      .insert(checkRun)
      .values({ checkId, scheduledAt: secondsFromNow(-30), status: 'running', startedAt })

    const scheduler = startScheduler(db, boss, { tickSeconds: 60, logger })
    await scheduler.stop()
    const runs = await db.select().from(checkRun).orderBy(checkRun.scheduledAt)
    expect(runs).toMatchObject([{ errorType: 'worker_lost' }, { status: 'pending' }])
    expect(logger.error).toHaveBeenCalledExactlyOnceWith({ count: 1 }, 'stuck runs closed')
  })
})
