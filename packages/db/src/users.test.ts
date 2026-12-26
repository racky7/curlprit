import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '.'
import { insertTestUser, testDatabaseUrl } from './test-database'

const { check, user } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 1 })

const UNIQUE_VIOLATION = '23505'

beforeEach(async () => {
  await db.delete(check)
  await db.delete(user)
})
afterAll(async () => {
  await db.delete(check)
  await db.delete(user)
  await close()
})

test('a new user is a member, and there is only one Owner', async () => {
  const [first, second] = [await insertTestUser(db, 'first'), await insertTestUser(db, 'second')]
  expect(await db.select({ role: user.role }).from(user)).toEqual([
    { role: 'member' },
    { role: 'member' },
  ])
  await db.update(user).set({ role: 'owner' }).where(eq(user.id, first))
  await expect(
    db.update(user).set({ role: 'owner' }).where(eq(user.id, second)),
  ).rejects.toMatchObject({ cause: { code: UNIQUE_VIOLATION } })
})

test("deleting a user deletes their checks, and nobody else's", async () => {
  const newCheck = {
    name: 'Health check',
    config: {
      method: 'GET' as const,
      url: 'https://api.example.com/health',
      headers: [],
      body: null,
    },
    intervalSeconds: 60,
  }
  const [leaving, staying] = [
    await insertTestUser(db, 'leaving'),
    await insertTestUser(db, 'staying'),
  ]
  await db.insert(check).values([
    { ...newCheck, userId: leaving },
    { ...newCheck, userId: staying },
  ])
  await db.delete(user).where(eq(user.id, leaving))
  expect(await db.select({ userId: check.userId }).from(check)).toEqual([{ userId: staying }])
})
