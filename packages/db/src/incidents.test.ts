import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '.'
import { insertTestUser, testDatabaseUrl } from './test-database'

const { check, incident } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 1 })

const OPENED_AT = new Date('2026-01-01T10:00:00Z')
const UNIQUE_VIOLATION = '23505'
const CHECK_VIOLATION = '23514'

let values: typeof incident.$inferInsert

beforeEach(async () => {
  await db.delete(check)
  const [created] = await db
    .insert(check)
    .values({
      userId: await insertTestUser(db),
      name: 'Health check',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  values = { checkId: created.id, startedAt: OPENED_AT, openedAt: OPENED_AT }
})
afterAll(async () => {
  await db.delete(check)
  await close()
})

test('a check has one open incident, and any number of resolved ones', async () => {
  const resolved = {
    ...values,
    recoveredAt: OPENED_AT,
    resolvedAt: OPENED_AT,
    resolvedReason: 'recovered' as const,
  }
  await db.insert(incident).values([resolved, resolved, values])
  await expect(db.insert(incident).values(values)).rejects.toMatchObject({
    cause: { code: UNIQUE_VIOLATION },
  })
})

test.each([{ resolvedAt: OPENED_AT }, { resolvedReason: 'recovered' as const }])(
  'a resolved incident needs both a time and a reason, not only %o',
  async (half) => {
    await expect(db.insert(incident).values({ ...values, ...half })).rejects.toMatchObject({
      cause: { code: CHECK_VIOLATION },
    })
  },
)

test.each([
  { resolvedAt: OPENED_AT, resolvedReason: 'recovered' as const },
  { resolvedAt: OPENED_AT, resolvedReason: 'check_paused' as const, recoveredAt: OPENED_AT },
  { recoveredAt: OPENED_AT },
])('only a recovered incident has a recovery time, unlike %o', async (fields) => {
  await expect(db.insert(incident).values({ ...values, ...fields })).rejects.toMatchObject({
    cause: { code: CHECK_VIOLATION },
  })
})

test('deleting a check deletes its incidents', async () => {
  await db.insert(incident).values(values)
  await db.delete(check).where(eq(check.id, values.checkId))
  expect(await db.$count(incident)).toBe(0)
})
