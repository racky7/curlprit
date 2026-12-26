import { PgBoss } from 'pg-boss'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vite-plus/test'

import { testDatabaseUrl } from '@curlprit/db/test-database'

import { QUEUES, setUpQueues } from './queues'

const boss = new PgBoss({
  connectionString: testDatabaseUrl(),
  schema: 'pgboss',
  supervise: false,
  schedule: false,
})

beforeAll(async () => {
  await boss.start()
  await setUpQueues(boss)
})
beforeEach(() => boss.deleteAllJobs(QUEUES.notify))
afterAll(async () => {
  await boss.deleteAllJobs(QUEUES.notify)
  await boss.stop()
})

const fetchNotify = () => boss.fetch(QUEUES.notify, { batchSize: 10, includeMetadata: true })

test('setting up again keeps the queues', async () => {
  await setUpQueues(boss)
  expect(await boss.getQueue(QUEUES.notify)).toMatchObject({ policy: 'singleton', retryLimit: 10 })
})

test('notifications are sent one at a time, and one waiting to retry does not hold up others', async () => {
  await boss.insert(QUEUES.notify, [{ data: { n: 1 } }, { data: { n: 2 } }])
  const [first, ...others] = await fetchNotify()
  if (!first) throw new Error('Fetched no job')
  expect(others).toEqual([])
  expect(first).toMatchObject({ retryCount: 0, retryLimit: 10 })
  expect(await fetchNotify()).toEqual([])

  await boss.fail(QUEUES.notify, first.id)
  const [second] = await fetchNotify()
  expect(second?.id).not.toBe(first.id)
  expect(second).toBeDefined()
})
