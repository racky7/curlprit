import { afterEach, expect, test, vi } from 'vite-plus/test'

import { queryClient } from '@/lib/query'
import type { CreateCheckInput } from '@curlprit/db/checks'

import {
  checkQueryOptions,
  checksQueryOptions,
  createCheck,
  deleteCheck,
  fetchCheck,
  fetchChecks,
  updateCheck,
} from './checks'

const input: CreateCheckInput = {
  name: 'Health check',
  type: 'http',
  config: { method: 'GET', url: 'https://api.example.com/health' },
  intervalSeconds: 60,
}

function stubFetch(respond: () => Promise<Response>) {
  const fetchStub = vi.fn<typeof fetch>(respond)
  vi.stubGlobal('fetch', fetchStub)
  return fetchStub
}

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

test('posts the check and returns the created one', async () => {
  const fetchStub = stubFetch(async () => Response.json({ check: { id: 'c1' } }, { status: 201 }))

  expect(await createCheck(input)).toEqual({ id: 'c1' })

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/checks')
  expect(init?.method).toBe('POST')
  expect(init?.body).toBe(JSON.stringify(input))
})

test('marks the cached list stale after creating a check', async () => {
  const { queryKey } = checksQueryOptions()
  queryClient.setQueryData(queryKey, [])
  stubFetch(async () => Response.json({ check: { id: 'c1' } }, { status: 201 }))

  await createCheck(input)

  expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
})

test('lists the checks', async () => {
  const fetchStub = stubFetch(async () => Response.json({ checks: [{ id: 'c1' }] }))

  expect(await fetchChecks()).toEqual([{ id: 'c1' }])
  expect(fetchStub.mock.calls[0]![0]).toBe('/api/checks')
})

test('reads one check', async () => {
  const fetchStub = stubFetch(async () => Response.json({ check: { id: 'c1' } }))

  expect(await fetchCheck('c1')).toEqual({ id: 'c1' })
  expect(fetchStub.mock.calls[0]![0]).toBe('/api/checks/c1')
})

test.each([
  ['an unknown id', 404, { error: 'Check not found' }],
  ['an id that is not a UUID', 400, { error: 'Invalid input', issues: [] }],
])('finds no check for %s', async (_case, status, body) => {
  stubFetch(async () => Response.json(body, { status }))
  expect(await fetchCheck('nope')).toBeNull()
})

test('passes on any other failure', async () => {
  stubFetch(async () => Response.json({ error: 'Something went wrong' }, { status: 500 }))

  await expect(fetchCheck('c1')).rejects.toThrow('Something went wrong')
  await expect(fetchChecks()).rejects.toThrow('Something went wrong')
  await expect(createCheck(input)).rejects.toThrow('Something went wrong')
  await expect(updateCheck('c1', { name: 'x' })).rejects.toThrow('Something went wrong')
})

test('saves an edit, keeps the saved check and marks the list stale', async () => {
  const list = checksQueryOptions().queryKey
  const edited = checkQueryOptions('c1').queryKey
  queryClient.setQueryData(list, [])
  const fetchStub = stubFetch(async () => Response.json({ check: { id: 'c1', name: 'Renamed' } }))

  expect(await updateCheck('c1', { name: 'Renamed' })).toEqual({ id: 'c1', name: 'Renamed' })

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/checks/c1')
  expect(init?.method).toBe('PATCH')
  expect(init?.body).toBe(JSON.stringify({ name: 'Renamed' }))
  expect(queryClient.getQueryData(edited)).toEqual({ id: 'c1', name: 'Renamed' })
  expect(queryClient.getQueryState(edited)?.isInvalidated).toBe(false)
  expect(queryClient.getQueryState(list)?.isInvalidated).toBe(true)
})

test('deletes a check and marks what is cached about it stale', async () => {
  const list = checksQueryOptions().queryKey
  const deleted = checkQueryOptions('c1').queryKey
  queryClient.setQueryData(list, [])
  queryClient.setQueryData(deleted, null)
  const fetchStub = stubFetch(async () => new Response(null, { status: 204 }))

  await deleteCheck('c1')

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/checks/c1')
  expect(init?.method).toBe('DELETE')
  expect(queryClient.getQueryState(list)?.isInvalidated).toBe(true)
  expect(queryClient.getQueryState(deleted)?.isInvalidated).toBe(true)
})
