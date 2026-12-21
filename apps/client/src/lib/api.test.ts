import { expect, test } from 'vite-plus/test'

import { ApiError, getDataOrThrow } from './api'

const answer = (body: unknown, status: number) => Promise.resolve(Response.json(body, { status }))

test('returns the body of a successful answer', async () => {
  expect(await getDataOrThrow(answer({ checks: [] }, 200))).toEqual({ checks: [] })
})

test('returns undefined for 204, which has no body', async () => {
  const response = Promise.resolve(new Response(null, { status: 204 }))
  expect(await getDataOrThrow(response)).toBeUndefined()
})

test.each([
  ['the server message', 404, { error: 'Check not found' }, 'Check not found'],
  [
    'the first issue',
    400,
    { error: 'Invalid input', issues: [{ path: 'name', message: 'Enter a name' }] },
    'Enter a name',
  ],
  [
    'the error when there are no issues',
    400,
    { error: 'Malformed JSON', issues: [] },
    'Malformed JSON',
  ],
  [
    'what to do when signed out',
    401,
    { error: 'Not signed in' },
    'Your session has expired. Sign in again.',
  ],
  ['a fallback for an unknown body', 500, { message: 'x' }, 'Something went wrong'],
])('throws %s, with the status', async (_case, status, body, message) => {
  const error = await getDataOrThrow(answer(body, status)).catch((thrown: unknown) => thrown)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ message, status })
})

test('throws a fallback for an answer that is not JSON', async () => {
  const response = Promise.resolve(new Response('Bad gateway', { status: 502 }))
  await expect(getDataOrThrow(response)).rejects.toMatchObject({
    message: 'Something went wrong',
    status: 502,
  })
})

test('explains a network failure', async () => {
  await expect(
    getDataOrThrow(Promise.reject<Response>(new TypeError('Failed to fetch'))),
  ).rejects.toThrow("Couldn't reach the server.")
})
