// Signing up, through the whole app and Better Auth.
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { testDatabaseUrl } from '@curlprit/db/test-database'

const { check, user } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const ORIGIN = 'http://localhost:5190'
const sam = { name: 'Sam', email: 'sam@example.com', password: 'a-long-test-password' }

let app: typeof import('./app').app
let closeAppDatabase: () => Promise<void>

beforeAll(async () => {
  // The app reads its environment when it's imported.
  vi.stubEnv('DATABASE_URL', testDatabaseUrl())
  vi.stubEnv('BETTER_AUTH_SECRET', 'only-for-tests-and-at-least-32-characters')
  vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:4100')
  vi.stubEnv('WEB_ORIGIN', ORIGIN)
  app = (await import('./app')).app
  closeAppDatabase = (await import('./lib/db')).closeDatabase
})
beforeEach(async () => {
  await db.delete(user)
})
afterAll(async () => {
  await db.delete(user)
  vi.unstubAllEnvs()
  await closeAppDatabase()
  await close()
})

/** `cookie` says who is asking: what `signUp` returned. */
async function request(method: string, path: string, json?: object, cookie = '') {
  const response = await app.request(`http://localhost:4100/api${path}`, {
    method,
    headers: { origin: ORIGIN, cookie, ...(json && { 'content-type': 'application/json' }) },
    ...(json && { body: JSON.stringify(json) }),
  })
  const cookies = response.headers.getSetCookie().join('; ')
  return { status: response.status, body: JSON.parse(await response.text()), cookies }
}

const signUp = (input: object) => request('POST', '/auth/sign-up/email', input)

test('anyone can sign up, and is signed in with nothing but their own checks', async () => {
  const first = await signUp(sam)
  expect(first.status).toBe(200)
  const second = await signUp({ ...sam, name: 'Alex', email: 'alex@example.com' })

  const newCheck = {
    name: 'Orders API',
    type: 'http',
    config: { method: 'GET', url: 'https://api.example.com/orders' },
    intervalSeconds: 60,
  }
  expect((await request('POST', '/checks', newCheck, first.cookies)).status).toBe(201)
  expect((await request('GET', '/checks', undefined, first.cookies)).body.checks).toHaveLength(1)
  expect((await request('GET', '/checks', undefined, second.cookies)).body.checks).toEqual([])
  expect(await db.$count(check)).toBe(1)
})

test('an email can have one account, whatever its case', async () => {
  await signUp(sam)
  expect((await signUp({ ...sam, email: 'SAM@example.com' })).status).toBe(422)
  expect(await db.$count(user)).toBe(1)
})

test('a password needs at least 12 characters', async () => {
  expect((await signUp({ ...sam, password: 'too-short' })).status).toBe(400)
  expect(await db.$count(user)).toBe(0)
})

test("a role can't be chosen, when signing up or later", async () => {
  await signUp({ ...sam, role: 'owner' })
  const { cookies } = await signUp({ ...sam, email: 'alex@example.com' })
  await request('POST', '/auth/update-user', { name: 'Alex', role: 'owner' }, cookies)
  expect(await db.$count(user)).toBe(2)
  expect(await db.$count(user, eq(user.role, 'owner'))).toBe(0)
})
