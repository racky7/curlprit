import { DrizzleQueryError } from 'drizzle-orm'
import { Hono } from 'hono'
import { expect, test, vi } from 'vite-plus/test'

import { createLogger } from '@curlprit/log'

import { handleError } from './handle-error'

const lines = vi.hoisted((): string[] => [])
vi.mock('./logger', () => ({
  logger: createLogger({}, { destination: { write: (line) => void lines.push(line) } }),
}))

test('a failed query answers a plain 500 and never logs the query values', async () => {
  const app = new Hono()
    .get('/', () => {
      throw new DrizzleQueryError('insert …', ['secret-key'], new Error('connection lost'))
    })
    .onError(handleError)

  const response = await app.request('/')
  const logged = lines.join('')

  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: 'Something went wrong' })
  expect(logged).toContain('connection lost')
  expect(logged).not.toContain('secret-key')
})
