import { afterEach, expect, test, vi } from 'vite-plus/test'

import { queryClient } from '@/lib/query'

import { fetchRun, runsQueryOptions } from './runs'

function stubFetch(...answers: Response[]) {
  const fetchStub = vi.fn<typeof fetch>()
  for (const answer of answers) fetchStub.mockResolvedValueOnce(answer)
  vi.stubGlobal('fetch', fetchStub)
  return fetchStub
}

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

test('continues from the last run, and stops at the end', async () => {
  const run = (id: string, scheduledAt: string) => ({ id, scheduledAt })
  const fetchStub = stubFetch(
    Response.json({
      runs: [run('r3', '2026-01-01T10:03:00.000Z'), run('r2', '2026-01-01T10:02:00.000Z')],
      hasMore: true,
    }),
    Response.json({ runs: [run('r1', '2026-01-01T10:01:00.000Z')], hasMore: false }),
  )

  // Asks for more pages than there are.
  const { pages } = await queryClient.fetchInfiniteQuery({ ...runsQueryOptions('c1'), pages: 5 })

  expect(pages.flatMap(({ runs }) => runs.map(({ id }) => id))).toEqual(['r3', 'r2', 'r1'])
  expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
    '/api/checks/c1/runs',
    '/api/checks/c1/runs?before=2026-01-01T10%3A02%3A00.000Z',
  ])
})

test('a period limits every page', async () => {
  const fetchStub = stubFetch(
    Response.json({ runs: [{ scheduledAt: '2026-01-01T10:02:00.000Z' }], hasMore: true }),
    Response.json({ runs: [], hasMore: false }),
  )
  const period = { from: '2026-01-01T10:00:00.000Z', before: '2026-01-01T10:03:00.000Z' }
  await queryClient.fetchInfiniteQuery({ ...runsQueryOptions('c1', period), pages: 2 })

  expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
    '/api/checks/c1/runs?from=2026-01-01T10%3A00%3A00.000Z&before=2026-01-01T10%3A03%3A00.000Z',
    '/api/checks/c1/runs?from=2026-01-01T10%3A00%3A00.000Z&before=2026-01-01T10%3A02%3A00.000Z',
  ])
})

test('a missing run is null, and any other failure throws', async () => {
  stubFetch(
    Response.json({ error: 'Run not found' }, { status: 404 }),
    Response.json({ error: 'Not a valid run id' }, { status: 400 }),
    Response.json({ error: 'Something went wrong' }, { status: 500 }),
  )
  expect(await fetchRun('c1', 'r1')).toBeNull()
  expect(await fetchRun('c1', 'nonsense')).toBeNull()
  await expect(fetchRun('c1', 'r1')).rejects.toThrow('Something went wrong')
})
