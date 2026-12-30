import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import { evaluateCheck } from './evaluate-check'
import { QUEUES, type JobQueue } from './queues'

const { check, checkRun, incident, slackChannel } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 5 })

const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)
const NEXT_HOUR = minute(60)
const queue = { insert: vi.fn<JobQueue['insert']>(async () => null) }

type Status = (typeof checkRun.$inferInsert)['status']
let checkId: string

beforeEach(async () => {
  vi.clearAllMocks()
  await db.delete(check)
  await db.delete(slackChannel)
  const [created] = await db
    .insert(check)
    .values({
      userId: await insertTestUser(db),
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
  await db.delete(slackChannel)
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
    changes.push((await evaluateCheck(db, checkId, minute(from + i + 0.5), queue))?.type ?? null)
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
      waiting = evaluateCheck(db, checkId, minute(2), queue)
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
    expect(await evaluateCheck(db, checkId, minute(2), queue)).toBeNull()
    expect(await evaluateCheck(db, crypto.randomUUID(), minute(2), queue)).toBeNull()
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

describe('evidence', () => {
  test('is queued once, when the incident opens', async () => {
    await finishRuns(0, 'failed', 'failed', 'failed', 'passed', 'passed')
    const [opened] = await readIncidents()
    expect(queue.insert.mock.calls.map(([name, jobs]) => [name, jobs])).toEqual([
      [QUEUES.buildEvidence, [{ data: { incidentId: opened?.id } }]],
    ])
  })

  test('that cannot be queued leaves the incident unopened, for the next run to try again', async () => {
    queue.insert.mockRejectedValueOnce(new Error('Queue is down'))
    await expect(finishRuns(0, 'failed', 'failed')).rejects.toThrow('Queue is down')
    expect(await readIncidents()).toEqual([])
    expect(await finishRuns(2, 'failed')).toEqual(['opened'])
  })
})

describe('Slack alerts', () => {
  async function insertChannel(userId: string) {
    const webhookUrl = 'https://hooks.slack.com/services/T000/B000/secret'
    const [created] = await db
      .insert(slackChannel)
      .values({ userId, name: 'Alerts', webhookUrl })
      .returning()
    if (!created) throw new Error('Insert returned no Slack channel')
    return created.id
  }

  const readSlackJobs = () =>
    queue.insert.mock.calls
      .filter(([name]) => name === QUEUES.notifySlack)
      .map(([, jobs]) => jobs.map(({ data }) => data))

  test("are queued for each of the owner's channels, once when it opens and once when it recovers", async () => {
    const first = await insertChannel('test-user')
    const second = await insertChannel('test-user')
    await insertChannel(await insertTestUser(db, 'someone-else'))

    await finishRuns(0, 'failed', 'failed', 'failed', 'passed', 'passed', 'passed')

    const incidentId = (await readIncidents())[0]?.id
    const jobsFor = (event: string) =>
      expect.arrayContaining([
        { channelId: first, incidentId, event },
        { channelId: second, incidentId, event },
      ])
    const jobs = readSlackJobs()
    expect(jobs).toEqual([jobsFor('opened'), jobsFor('recovered')])
    expect(jobs.map(({ length }) => length)).toEqual([2, 2])
  })

  test('that cannot be queued leave the incident unopened, for the next run to try again', async () => {
    await insertChannel('test-user')
    queue.insert.mockImplementation(async (name) => {
      if (name === QUEUES.notifySlack) throw new Error('Queue is down')
      return null
    })
    await expect(finishRuns(0, 'failed', 'failed')).rejects.toThrow('Queue is down')
    queue.insert.mockImplementation(async () => null)
    expect(await readIncidents()).toEqual([])
    expect(await finishRuns(2, 'failed')).toEqual(['opened'])
  })
})
