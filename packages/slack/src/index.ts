// Calls Slack's Web API. No database access. Nothing here throws: a problem is a result.
import * as z from 'zod'

const TIMEOUT_MS = 10_000
/** Slack's own problems, or too many calls. Any other error needs someone to fix the setup. */
const TEMPORARY_ERRORS = [
  'ratelimited',
  'rate_limited',
  'internal_error',
  'fatal_error',
  'service_unavailable',
  'request_timeout',
]
/** 200 is the most Slack recommends. It allows about 20 of these calls a minute. */
const CHANNELS_PER_PAGE = 200
const MAX_CHANNEL_PAGES = 10

export type SlackAccess = {
  token: string
  /** Only tests change this. */
  apiUrl?: string
}

export type SlackFailure = { ok: false; error: string; isTemporary: boolean }

export type SlackChannel = { id: string; name: string; isPrivate: boolean }

export type SlackMessage = {
  channelId: string
  /** In Slack's markup: escape anything that isn't meant as formatting. */
  text: string
  /** Replies to this message, and shows the reply in the channel too. */
  threadTs?: string | null
}

const channelSchema = z.object({
  id: z.string(),
  name: z.string(),
  is_private: z.boolean().default(false),
  is_archived: z.boolean().default(false),
})

export async function postMessage(
  access: SlackAccess,
  { channelId, text, threadTs }: SlackMessage,
): Promise<{ ok: true; channelId: string; ts: string } | SlackFailure> {
  const result = await call(
    access,
    'chat.postMessage',
    {
      channel: channelId,
      text,
      ...(threadTs && { thread_ts: threadTs, reply_broadcast: 'true' }),
      unfurl_links: 'false',
      unfurl_media: 'false',
    },
    z.object({ channel: z.string(), ts: z.string() }),
  )
  return result.ok ? { ok: true, channelId: result.data.channel, ts: result.data.ts } : result
}

/** The workspace a token belongs to. */
export async function getWorkspace(
  access: SlackAccess,
): Promise<{ ok: true; id: string; name: string } | SlackFailure> {
  const result = await call(
    access,
    'auth.test',
    {},
    z.object({ team_id: z.string(), team: z.string() }),
  )
  return result.ok ? { ok: true, id: result.data.team_id, name: result.data.team } : result
}

/** Public channels, and private ones the bot is in, without archived ones. `hasMore` if cut short. */
export async function listChannels(
  access: SlackAccess,
  { maxPages = MAX_CHANNEL_PAGES } = {},
): Promise<{ ok: true; channels: SlackChannel[]; hasMore: boolean } | SlackFailure> {
  const channels: SlackChannel[] = []
  let cursor = ''
  for (let page = 0; page < maxPages; page++) {
    const result = await call(
      access,
      'conversations.list',
      {
        types: 'public_channel,private_channel',
        exclude_archived: 'true',
        limit: String(CHANNELS_PER_PAGE),
        ...(cursor && { cursor }),
      },
      z.object({
        channels: z.array(channelSchema),
        response_metadata: z.object({ next_cursor: z.string().default('') }).optional(),
      }),
    )
    if (!result.ok) return result
    for (const { id, name, is_private: isPrivate } of result.data.channels) {
      channels.push({ id, name, isPrivate })
    }
    cursor = result.data.response_metadata?.next_cursor ?? ''
    if (!cursor) break
  }
  return { ok: true, channels, hasMore: cursor !== '' }
}

export async function getChannel(
  access: SlackAccess,
  channelId: string,
): Promise<{ ok: true; id: string; name: string } | SlackFailure> {
  const result = await call(
    access,
    'conversations.info',
    { channel: channelId },
    z.object({ channel: channelSchema }),
  )
  if (!result.ok) return result
  const { id, name, is_archived: isArchived } = result.data.channel
  return isArchived
    ? { ok: false, error: 'is_archived', isTemporary: false }
    : { ok: true, id, name }
}

/** Slack only takes form fields for the calls that read, so all of them use those. */
async function call<T>(
  { token, apiUrl = 'https://slack.com/api' }: SlackAccess,
  method: string,
  fields: Record<string, string>,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | SlackFailure> {
  try {
    const response = await fetch(`${apiUrl}/${method}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: new URLSearchParams(fields),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 429 || response.status >= 500) {
      return { ok: false, error: `HTTP ${response.status}`, isTemporary: true }
    }
    const body: unknown = await response.json()
    const failure = z.object({ ok: z.literal(false), error: z.string() }).safeParse(body)
    if (failure.success) {
      const { error } = failure.data
      return { ok: false, error, isTemporary: TEMPORARY_ERRORS.includes(error) }
    }
    return {
      ok: true,
      data: z
        .object({ ok: z.literal(true) })
        .and(schema)
        .parse(body),
    }
  } catch {
    return { ok: false, error: 'No valid answer from Slack', isTemporary: true }
  }
}
