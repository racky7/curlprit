import { afterEach, expect, test, vi } from 'vite-plus/test'

import { queryClient } from '@/lib/query'

import {
  connectSlack,
  disconnectSlack,
  slackChannelsQueryOptions,
  slackQueryOptions,
} from './slack'

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

test('connecting and disconnecting update the page, and drop the old channel list', async () => {
  const slack = { teamName: 'Acme', tokenHint: 'abcd', channel: null }
  const channels = { channels: [], hasMore: false }
  const read = () => [
    queryClient.getQueryData(slackQueryOptions().queryKey),
    queryClient.getQueryData(slackChannelsQueryOptions().queryKey),
  ]
  const fetchStub = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchStub)

  queryClient.setQueryData(slackChannelsQueryOptions().queryKey, channels)
  fetchStub.mockResolvedValueOnce(Response.json({ slack }))
  await connectSlack('xoxb-test')
  expect(read()).toEqual([slack, undefined])

  queryClient.setQueryData(slackChannelsQueryOptions().queryKey, channels)
  fetchStub.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await disconnectSlack()
  expect(read()).toEqual([null, undefined])
})
