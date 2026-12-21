import { DrizzleQueryError } from 'drizzle-orm'
import { Hono } from 'hono'
import { expect, test, vi } from 'vite-plus/test'

import { handleError } from './handle-error'

test('a failed query answers a plain 500 and never logs the query values', async () => {
  const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  const app = new Hono()
    .get('/', () => {
      throw new DrizzleQueryError('insert …', ['secret-key'], new Error('connection lost'))
    })
    .onError(handleError)

  const response = await app.request('/')
  const logged = stderr.mock.calls.join('')
  stderr.mockRestore()

  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: 'Something went wrong' })
  expect(logged).toContain('connection lost')
  expect(logged).not.toContain('secret-key')
})
