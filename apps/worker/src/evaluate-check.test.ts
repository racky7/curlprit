import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { testDatabaseUrl } from '@curlprit/db/test-database'

import { evaluateCheck } from './evaluate-check'
import { QUEUES, type JobQueue } from './queues'

const { check, checkRun, incident, notification, slackConnection } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 5 })

const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)
const NEXT_HOUR = minute(60)

type Status = (typeof checkRun.$inferInsert)['status']
let checkId: string

beforeEach(async () => {
  await db.delete(check)
  const [created] = await db
    .insert(check)
    .values({
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 3600,
      nextRunAt: NEXT_HOUR,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  checkId = created.id
})
afterAll(async () => {
  await db.delete(check)
  await close()
})

/** Saves one run a minute, starting at minute `from`, without evaluating them. */
async function saveRuns(from: number, ...statuses: Status[]) {
  await db
    .insert(checkRun)
    .values(statuses.map((status, i) => ({ checkId, scheduledAt: minute(from + i), status })))
}

/** Saves one run a minute like `saveRuns`, evaluating the check half a minute after each. */
async function finishRuns(from: number, ...statuses: Status[]) {
  const changes = []
  for (const [i, status] of statuses.entries()) {
    await saveRuns(from + i, status)
    changes.push((await evaluateCheck(db, checkId, minute(from + i + 0.5)))?.type ?? null)
  }
  return changes
}

const readIncidents = () => db.select().from(incident).orderBy(incident.openedAt)

async function readCheck() {
  const [found] = await db.select().from(check).where(eq(check.id, checkId))
  if (!found) throw new Error('Check not found')
  return found
}

describe('opening', () => {
  test.each<{ runs: Status[]; changes: (string | null)[]; startedAt: Date }>([
    { runs: ['failed', 'failed'], changes: [null, 'opened'], startedAt: minute(0) },
    {
      runs: ['passed', 'failed', 'passed', 'failed'],
      changes: [null, null, null, 'opened'],
      startedAt: minute(1),
    },
    {
      runs: ['failed', 'error', 'error', 'failed'],
      changes: [null, null, null, 'opened'],
      startedAt: minute(0),
    },
  ])('$runs opens an incident', async ({ runs, changes, startedAt }) => {
    expect(await finishRuns(0, ...runs)).toEqual(changes)
    expect(await readIncidents()).toMatchObject([
      { checkId, startedAt, openedAt: minute(runs.length - 0.5), resolvedAt: null },
    ])
  })

  test.each<{ runs: Status[] }>([
    { runs: ['failed'] },
    { runs: ['failed', 'passed', 'passed', 'failed'] },
    { runs: ['error', 'error', 'error'] },
    { runs: ['failed', 'pending', 'running'] },
  ])('$runs opens nothing', async ({ runs }) => {
    await finishRuns(0, ...runs)
    expect(await readIncidents()).toEqual([])
  })

  test('more failures keep the same incident', async () => {
    expect(await finishRuns(0, 'failed', 'failed', 'failed')).toEqual([null, 'opened', null])
    expect(await readIncidents()).toHaveLength(1)
  })

  test('waits for another evaluation of the same check, then sees its incident', async () => {
    await saveRuns(0, 'failed', 'failed')
    let waiting: ReturnType<typeof evaluateCheck> | undefined
    await db.transaction(async (tx) => {
      await tx.select().from(check).where(eq(check.id, checkId)).for('update')
      waiting = evaluateCheck(db, checkId, minute(2))
      // Long enough for it to finish, if it didn't wait for the lock.
      await new Promise((resolve) => setTimeout(resolve, 200))
      await tx.insert(incident).values({ checkId, startedAt: minute(0), openedAt: minute(2) })
    })
    expect(await waiting).toBeNull()
    expect(await readIncidents()).toHaveLength(1)
  })

  test('a paused or deleted check is left alone', async () => {
    await saveRuns(0, 'failed', 'failed')
    await db.update(check).set({ isActive: false })
    expect(await evaluateCheck(db, checkId, minute(2))).toBeNull()
    expect(await evaluateCheck(db, crypto.randomUUID(), minute(2))).toBeNull()
    expect(await readIncidents()).toEqual([])
  })
})

describe('resolving', () => {
  test('takes 2 passes in a row, and recovered at the first of them', async () => {
    await finishRuns(0, 'failed', 'failed')
    expect(await finishRuns(2, 'passed', 'failed', 'passed', 'passed')).toEqual([
      null,
      null,
      null,
      'resolved',
    ])
    expect(await readIncidents()).toMatchObject([
      { recoveredAt: minute(4), resolvedAt: minute(5.5), resolvedReason: 'recovered' },
    ])
  })

  test('resets the count, so another incident needs 2 new failures', async () => {
    await saveRuns(0, 'failed', 'failed')
    // Closed by pausing the check, so there are no passes in between.
    await db.insert(incident).values({
      checkId,
      startedAt: minute(0),
      openedAt: minute(1),
      resolvedAt: minute(2),
      resolvedReason: 'check_paused',
    })
    expect(await finishRuns(3, 'failed', 'failed')).toEqual([null, 'opened'])
    expect(await readIncidents()).toMatchObject([{}, { startedAt: minute(3), resolvedAt: null }])
  })
})

describe('confirmation runs', () => {
  test('follow a first failure, and are not an edit', async () => {
    const { updatedAt } = await readCheck()
    await finishRuns(0, 'failed')
    // Evaluated at 0:30, plus 30 seconds.
    expect(await readCheck()).toMatchObject({ nextRunAt: minute(1), updatedAt })
  })

  test('follow a first pass during an incident', async () => {
    await finishRuns(0, 'failed', 'failed')
    await db.update(check).set({ nextRunAt: NEXT_HOUR })
    await finishRuns(2, 'passed')
    expect((await readCheck()).nextRunAt).toEqual(minute(3))
  })

  test('never delay a check that is due sooner', async () => {
    await db.update(check).set({ nextRunAt: minute(0.75) })
    await finishRuns(0, 'failed')
    expect((await readCheck()).nextRunAt).toEqual(minute(0.75))
  })

  test.each<{ runs: Status[]; last: Status }>([
    { runs: [], last: 'passed' },
    { runs: ['failed'], last: 'failed' },
    { runs: ['failed'], last: 'passed' },
    { runs: ['failed', 'failed'], last: 'failed' },
    { runs: ['failed', 'failed', 'passed'], last: 'passed' },
  ])('do not follow $last after $runs', async ({ runs, last }) => {
    await finishRuns(0, ...runs)
    await db.update(check).set({ nextRunAt: NEXT_HOUR })
    await finishRuns(runs.length, last)
    expect((await readCheck()).nextRunAt).toEqual(NEXT_HOUR)
  })
})

describe('notifications', () => {
  const notifyQueue = { insert: vi.fn<JobQueue['insert']>(async () => null) }
  beforeEach(async () => {
    vi.clearAllMocks()
    await db.delete(slackConnection)
    await db.insert(slackConnection).values({
      botTokenEncrypted: 'not read here',
      tokenHint: 'abcd',
      teamId: 'T1',
      teamName: 'Acme',
      channelId: 'C1',
      channelName: 'alerts',
    })
  })
  afterAll(() => db.delete(slackConnection))

  /** Saves the runs, evaluating the check with a queue after the last one. */
  async function evaluateAfter(from: number, ...statuses: Status[]) {
    await saveRuns(from, ...statuses)
    return evaluateCheck(db, checkId, minute(from + statuses.length - 0.5), notifyQueue)
  }

  test('are saved and queued once when an incident opens, and once when it recovers', async () => {
    await evaluateAfter(0, 'failed', 'failed')
    await evaluateAfter(2, 'failed')
    await evaluateAfter(3, 'passed', 'passed')
    await evaluateAfter(5, 'passed')

    const saved = await db.select().from(notification).orderBy(notification.createdAt)
    expect(saved).toMatchObject([
      { type: 'opened', status: 'pending' },
      { type: 'recovered', status: 'pending' },
    ])
    expect(notifyQueue.insert.mock.calls.map(([queue, jobs]) => [queue, jobs])).toEqual(
      saved.map(({ id }) => [QUEUES.notify, [{ data: { notificationId: id } }]]),
    )
  })

  test('that cannot be queued leave the incident unopened, for the next run to try again', async () => {
    notifyQueue.insert.mockRejectedValueOnce(new Error('Queue is down'))
    await expect(evaluateAfter(0, 'failed', 'failed')).rejects.toThrow('Queue is down')
    expect(await readIncidents()).toEqual([])
    expect(await evaluateAfter(2, 'failed')).toMatchObject({ type: 'opened' })
  })

  test.each([
    ['Slack is not connected', () => db.delete(slackConnection)],
    [
      'no channel is chosen',
      () => db.update(slackConnection).set({ channelId: null, channelName: null }),
    ],
  ])('are not saved while %s', async (_, turnOff) => {
    await turnOff()
    await evaluateAfter(0, 'failed', 'failed')
    await evaluateAfter(2, 'passed', 'passed')
    expect(await readIncidents()).toMatchObject([{ resolvedReason: 'recovered' }])
    expect(notifyQueue.insert).not.toHaveBeenCalled()
    expect(await db.$count(notification)).toBe(0)
  })
})
