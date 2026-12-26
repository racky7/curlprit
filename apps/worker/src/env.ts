import * as z from 'zod'

import { secretsKeySchema } from '@curlprit/db/secrets'

const envSchema = z.object({
  DATABASE_URL: z.url(),
  /** How often the scheduler looks for due checks. */
  SCHEDULER_TICK_SECONDS: z.coerce.number().positive().default(5),
  /** How many runs this worker executes at once. */
  RUN_CONCURRENCY: z.coerce.number().int().positive().default(10),
  /** The web app's origin, for links in Slack messages. */
  WEB_ORIGIN: z.url().default('http://localhost:5190'),
  /** Decrypts the secrets kept in the database. The server needs the same one. */
  SECRETS_KEY: secretsKeySchema,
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
