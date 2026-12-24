import { afterEach, expect, test, vi } from 'vite-plus/test'

import { queryClient } from '@/lib/query'

import { fetchIncident, incidentsQueryOptions } from './incidents'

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

test('continues from the last incident, and stops at the end', async () => {
  const fetchStub = stubFetch(
    Response.json({ incidents: [{ id: 'i3' }, { id: 'i2' }], hasMore: true }),
    Response.json({ incidents: [{ id: 'i1' }], hasMore: false }),
  )

  // Asks for more pages than there are.
  const { pages } = await queryClient.fetchInfiniteQuery({ ...incidentsQueryOptions(), pages: 5 })

  expect(pages.flatMap(({ incidents }) => incidents.map(({ id }) => id))).toEqual([
    'i3',
    'i2',
    'i1',
  ])
  expect(fetchStub.mock.calls.map(([url]) => url)).toEqual([
    '/api/incidents',
    '/api/incidents?before=i2',
  ])
})

test('a missing incident is null, and any other failure throws', async () => {
  stubFetch(
    Response.json({ error: 'Incident not found' }, { status: 404 }),
    Response.json({ error: 'Not a valid incident id' }, { status: 400 }),
    Response.json({ error: 'Something went wrong' }, { status: 500 }),
  )
  expect(await fetchIncident('i1')).toBeNull()
  expect(await fetchIncident('nonsense')).toBeNull()
  await expect(fetchIncident('i1')).rejects.toThrow('Something went wrong')
})
