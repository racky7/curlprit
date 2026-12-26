import * as z from 'zod'

const envSchema = z
  .object({
    DATABASE_URL: z.url(),
    /** How often the scheduler looks for due checks. */
    SCHEDULER_TICK_SECONDS: z.coerce.number().positive().default(5),
    /** How many runs this worker executes at once. */
    RUN_CONCURRENCY: z.coerce.number().int().positive().default(10),
    /** The web app's origin, for links in Slack messages. */
    WEB_ORIGIN: z.url().default('http://localhost:5190'),
    /** Slack is off when both are missing or empty. */
    SLACK_BOT_TOKEN: z.string().default(''),
    SLACK_CHANNEL_ID: z.string().default(''),
  })
  .refine((env) => Boolean(env.SLACK_BOT_TOKEN) === Boolean(env.SLACK_CHANNEL_ID), {
    path: ['SLACK_BOT_TOKEN'],
    error: 'Set both SLACK_BOT_TOKEN and SLACK_CHANNEL_ID, or neither',
  })

export type Env = z.infer<typeof envSchema>

/** Parsed once at startup; a missing or invalid variable stops the process with a clear message. */
export const env: Env = (() => {
  const result = envSchema.safeParse(process.env)
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`)
  }
  return result.data
})()

/** Null when Slack is off. */
export const slackConfig = env.SLACK_BOT_TOKEN
  ? { token: env.SLACK_BOT_TOKEN, channelId: env.SLACK_CHANNEL_ID }
  : null
