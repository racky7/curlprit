import { queryOptions } from '@tanstack/react-query'

import { apiClient, getDataOrThrow } from '@/lib/api'
import { queryClient } from '@/lib/query'
import type { CreateSlackChannel, UpdateSlackChannel } from '@curlprit/db/slack'

const SLACK_CHANNELS_QUERY_KEY = ['slack-channels'] as const

const slackChannelsApi = apiClient.api['slack-channels']

/** A channel as the API returns it, without its webhook URL. */
export type SlackChannel = Awaited<ReturnType<typeof fetchSlackChannels>>[number]

export function slackChannelsQueryOptions() {
  return queryOptions({ queryKey: SLACK_CHANNELS_QUERY_KEY, queryFn: fetchSlackChannels })
}

/** Every channel, oldest first. */
async function fetchSlackChannels() {
  const { channels } = await getDataOrThrow(slackChannelsApi.$get())
  return channels
}

export async function createSlackChannel(input: CreateSlackChannel) {
  await getDataOrThrow(slackChannelsApi.$post({ json: input }))
  await queryClient.invalidateQueries({ queryKey: SLACK_CHANNELS_QUERY_KEY })
}

/** Leaving out the URL keeps the saved one. */
export async function updateSlackChannel(id: string, input: UpdateSlackChannel) {
  await getDataOrThrow(slackChannelsApi[':id'].$patch({ param: { id }, json: input }))
  await queryClient.invalidateQueries({ queryKey: SLACK_CHANNELS_QUERY_KEY })
}

/** Posts a test message to a URL that isn't saved. Throws Slack's reason if it refuses. */
export async function testWebhookUrl(webhookUrl: string) {
  await getDataOrThrow(slackChannelsApi.test.$post({ json: { webhookUrl } }))
}

/** The same for a saved channel. Throws Slack's reason if it refuses. The list is refreshed either way, as it shows how it went. */
export async function testSlackChannel(id: string) {
  try {
    await getDataOrThrow(slackChannelsApi[':id'].test.$post({ param: { id } }))
  } finally {
    await queryClient.invalidateQueries({ queryKey: SLACK_CHANNELS_QUERY_KEY })
  }
}

export async function deleteSlackChannel(id: string) {
  await getDataOrThrow(slackChannelsApi[':id'].$delete({ param: { id } }))
  await queryClient.invalidateQueries({ queryKey: SLACK_CHANNELS_QUERY_KEY })
}
