import { queryOptions } from '@tanstack/react-query'

import { apiClient, getDataOrThrow } from '@/lib/api'
import { queryClient } from '@/lib/query'

const SLACK_QUERY_KEY = ['slack'] as const
const CHANNELS_QUERY_KEY = ['slack-channels'] as const

/** Slack allows only a few channel lists a minute, and channels rarely change. */
const CHANNELS_STALE_TIME_MS = 60_000

const slackApi = apiClient.api.integrations.slack

/** The connected workspace and channel. */
export type SlackConnection = NonNullable<Awaited<ReturnType<typeof fetchSlack>>>

/** Null when Slack isn't connected. */
export function slackQueryOptions() {
  return queryOptions({ queryKey: SLACK_QUERY_KEY, queryFn: fetchSlack })
}

export function slackChannelsQueryOptions() {
  return queryOptions({
    queryKey: CHANNELS_QUERY_KEY,
    queryFn: () => getDataOrThrow(slackApi.channels.$get()),
    staleTime: CHANNELS_STALE_TIME_MS,
    // The server already explains what to do, and asking again costs another list.
    retry: false,
  })
}

async function fetchSlack() {
  const { slack } = await getDataOrThrow(slackApi.$get())
  return slack
}

export async function connectSlack(token: string) {
  const { slack } = await getDataOrThrow(slackApi.$put({ json: { token } }))
  // They belong to the old token.
  queryClient.removeQueries({ queryKey: CHANNELS_QUERY_KEY })
  queryClient.setQueryData(slackQueryOptions().queryKey, slack)
}

export async function chooseSlackChannel(channelId: string) {
  const { slack } = await getDataOrThrow(slackApi.$patch({ json: { channelId } }))
  queryClient.setQueryData(slackQueryOptions().queryKey, slack)
}

export async function sendSlackTest() {
  await getDataOrThrow(slackApi.test.$post())
}

export async function disconnectSlack() {
  await getDataOrThrow(slackApi.$delete())
  queryClient.removeQueries({ queryKey: CHANNELS_QUERY_KEY })
  queryClient.setQueryData(slackQueryOptions().queryKey, null)
}
