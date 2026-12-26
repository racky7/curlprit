import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '.'
import { testDatabaseUrl } from './test-database'

const { check, incident, notification } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 1 })

const OPENED_AT = new Date('2026-01-01T10:00:00Z')
const UNIQUE_VIOLATION = '23505'
const CHECK_VIOLATION = '23514'

let incidentId: string

beforeEach(async () => {
  await db.delete(check)
  const [createdCheck] = await db
    .insert(check)
    .values({
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!createdCheck) throw new Error('Insert returned no check')
  const [createdIncident] = await db
    .insert(incident)
    .values({ checkId: createdCheck.id, startedAt: OPENED_AT, openedAt: OPENED_AT })
    .returning()
  if (!createdIncident) throw new Error('Insert returned no incident')
  incidentId = createdIncident.id
})
afterAll(async () => {
  await db.delete(check)
  await close()
})

test('an incident has at most one notification of each type', async () => {
  await db.insert(notification).values([
    { incidentId, type: 'opened' },
    { incidentId, type: 'recovered' },
  ])
  await expect(
    db.insert(notification).values({ incidentId, type: 'opened' }),
  ).rejects.toMatchObject({ cause: { code: UNIQUE_VIOLATION } })
})

test.each([
  { status: 'sent' as const },
  { status: 'sent' as const, sentAt: OPENED_AT },
  { slackTs: '1.2' },
  { status: 'failed' as const },
  { error: 'not_in_channel' },
])('the status has to match the other fields, unlike %o', async (fields) => {
  await expect(
    db.insert(notification).values({ incidentId, type: 'opened', ...fields }),
  ).rejects.toMatchObject({ cause: { code: CHECK_VIOLATION } })
})

test('deleting a check deletes its notifications', async () => {
  await db.insert(notification).values({ incidentId, type: 'opened' })
  await db.delete(check)
  expect(await db.$count(notification)).toBe(0)
})
