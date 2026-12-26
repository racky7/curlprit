// Posts messages to Slack. No database access.
import * as z from 'zod'

const TIMEOUT_MS = 10_000
/** Slack's own problems, or too many messages. Any other error needs someone to fix the setup. */
const TEMPORARY_ERRORS = [
  'ratelimited',
  'rate_limited',
  'internal_error',
  'fatal_error',
  'service_unavailable',
  'request_timeout',
]

export type SlackConfig = {
  token: string
  channelId: string
  /** Only tests change this. */
  apiUrl?: string
}

export type SlackMessage = {
  channelId: string
  /** In Slack's markup: escape anything that isn't meant as formatting. */
  text: string
  /** Replies to this message, and shows the reply in the channel too. */
  threadTs?: string | null
}

export type SlackResult =
  | { ok: true; channelId: string; ts: string }
  | { ok: false; error: string; isTemporary: boolean }

const responseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), channel: z.string(), ts: z.string() }),
  z.object({ ok: z.literal(false), error: z.string() }),
])

/** Never throws: a problem is a result. */
export async function postMessage(
  { token, apiUrl = 'https://slack.com/api' }: SlackConfig,
  { channelId, text, threadTs }: SlackMessage,
): Promise<SlackResult> {
  try {
    const response = await fetch(`${apiUrl}/chat.postMessage`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        channel: channelId,
        text,
        ...(threadTs && { thread_ts: threadTs, reply_broadcast: true }),
        unfurl_links: false,
        unfurl_media: false,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.status === 429 || response.status >= 500) {
      return { ok: false, error: `HTTP ${response.status}`, isTemporary: true }
    }
    const result = responseSchema.parse(await response.json())
    if (result.ok) return { ok: true, channelId: result.channel, ts: result.ts }
    return { ok: false, error: result.error, isTemporary: TEMPORARY_ERRORS.includes(result.error) }
  } catch {
    return { ok: false, error: 'No valid answer from Slack', isTemporary: true }
  }
}
