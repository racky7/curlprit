// The shape and limits of a Slack channel.
// Keep this file free of database imports: the client uses it too, through `@curlprit/db/slack`.
import * as z from 'zod'

export const MAX_SLACK_CHANNELS = 5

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
