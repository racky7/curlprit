import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '.'
import type { Evidence } from './evidence'
import { insertTestUser, testDatabaseUrl } from './test-database'

const { check, checkRun, evidence, incident } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 1 })

const NOW = new Date('2026-01-01T10:00:00Z')
const UNIQUE_VIOLATION = '23505'
const content: Evidence = { kind: 'check_edit', editedAt: NOW.toISOString() }

let checkId: string
let incidentId: string

beforeEach(async () => {
  await db.delete(check)
  const [createdCheck] = await db
    .insert(check)
    .values({
      userId: await insertTestUser(db),
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!createdCheck) throw new Error('Insert returned no check')
  checkId = createdCheck.id
  const [opened] = await db
    .insert(incident)
    .values({ checkId, startedAt: NOW, openedAt: NOW })
    .returning()
  if (!opened) throw new Error('Insert returned no incident')
  incidentId = opened.id
})
afterAll(async () => {
  await db.delete(check)
  await close()
})

test('a number is used once per incident', async () => {
  await db.insert(evidence).values({ incidentId, number: 1, content })
  expect(await db.select().from(evidence)).toMatchObject([{ incidentId, number: 1, content }])
  await expect(
    db.insert(evidence).values({ incidentId, number: 1, content }),
  ).rejects.toMatchObject({ cause: { code: UNIQUE_VIOLATION } })
})

test('deleting a check deletes its evidence', async () => {
  await db.insert(evidence).values({ incidentId, number: 1, content })
  await db.delete(check).where(eq(check.id, checkId))
  expect(await db.$count(evidence)).toBe(0)
})

test.each([{ $: ['object' as const], '$.id': ['string' as const] }, 'too_many' as const])(
  'a run keeps its response fields: %o',
  async (responseFields) => {
    await db.insert(checkRun).values({ checkId, scheduledAt: NOW, responseFields })
    expect(await db.select().from(checkRun)).toMatchObject([{ responseFields }])
  },
)
