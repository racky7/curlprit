// What a Slack channel needs, and how to post to it. The server and the worker both do that.
// Keep this file free of database imports: the client uses it too, through `@curlprit/db/slack`.
import * as z from 'zod'

export const MAX_SLACK_CHANNELS = 5

const TIMEOUT_MS = 10_000

export const createSlackChannelSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(80, 'Use 80 characters or fewer'),
  /** Only Slack's own address: anything else would let a user make Curlprit call any server. */
  webhookUrl: z
    .string()
    .trim()
    .regex(
      /^https:\/\/hooks\.slack\.com\/services\/\w+\/\w+\/\w+$/,
      'Paste the full webhook URL. It starts with https://hooks.slack.com/services/',
    ),
})

/** Without a URL, the saved one stays. */
export const updateSlackChannelSchema = createSlackChannelSchema.partial({ webhookUrl: true })

export type CreateSlackChannel = z.output<typeof createSlackChannelSchema>
export type UpdateSlackChannel = z.output<typeof updateSlackChannelSchema>

/** Throws if Slack didn't accept the message, with a reason that is safe to show and log. */
export async function postToSlack(webhookUrl: string, text: string): Promise<void> {
  let response: Response
  let answer: string
  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    answer = await response.text()
  } catch {
    // The original error can hold the URL, which is a secret.
    throw new Error("Couldn't reach Slack")
  }
  if (response.ok) return
  // Slack answers with a code such as `no_service`, but an outage can return a whole page.
  const reason = /^\w{1,50}$/.test(answer) ? answer : response.status
  throw new Error(`Slack refused the message (${reason})`)
}
