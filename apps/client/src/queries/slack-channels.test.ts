import { afterEach, expect, test, vi } from 'vite-plus/test'

import { queryClient } from '@/lib/query'

import {
  createSlackChannel,
  deleteSlackChannel,
  slackChannelsQueryOptions,
  testSlackChannel,
} from './slack-channels'

const input = { name: '#alerts', webhookUrl: 'https://hooks.slack.com/services/T000/B000/secret' }
const { queryKey } = slackChannelsQueryOptions()

function stubFetch(respond: () => Promise<Response>) {
  const fetchStub = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(respond)
  vi.stubGlobal('fetch', fetchStub)
  return fetchStub
}

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

test('lists the channels', async () => {
  const fetchStub = stubFetch(async () => Response.json({ channels: [{ id: 's1' }] }))

  expect(await queryClient.fetchQuery(slackChannelsQueryOptions())).toEqual([{ id: 's1' }])
  expect(fetchStub.mock.calls[0]![0]).toBe('/api/slack-channels')
})

test('adds a channel and marks the list stale', async () => {
  queryClient.setQueryData(queryKey, [])
  const fetchStub = stubFetch(async () => Response.json({ channel: { id: 's1' } }, { status: 201 }))

  await createSlackChannel(input)

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/slack-channels')
  expect(init?.method).toBe('POST')
  expect(init?.body).toBe(JSON.stringify(input))
  expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
})

test("passes on Slack's reason when it refuses the test message", async () => {
  const error = 'Slack refused the message (no_service)'
  stubFetch(async () => Response.json({ error, issues: [] }, { status: 400 }))
  await expect(createSlackChannel(input)).rejects.toThrow(error)
})

test('sends a test message, and marks the list stale even when Slack refuses', async () => {
  queryClient.setQueryData(queryKey, [])
  const error = 'Slack refused the message (no_service)'
  const fetchStub = stubFetch(async () => Response.json({ error, issues: [] }, { status: 502 }))

  await expect(testSlackChannel('s1')).rejects.toThrow(error)

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/slack-channels/s1/test')
  expect(init?.method).toBe('POST')
  expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
})

test('removes a channel and marks the list stale', async () => {
  queryClient.setQueryData(queryKey, [])
  const fetchStub = stubFetch(async () => new Response(null, { status: 204 }))

  await deleteSlackChannel('s1')

  const [url, init] = fetchStub.mock.calls[0]!
  expect(url).toBe('/api/slack-channels/s1')
  expect(init?.method).toBe('DELETE')
  expect(queryClient.getQueryState(queryKey)?.isInvalidated).toBe(true)
})
