import * as z from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.url(),
  SERVER_PORT: z.coerce.number().int().positive().default(4100),
  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  BETTER_AUTH_URL: z.url(),
  /** The web app's origin: trusted for auth cookies and CORS. */
  WEB_ORIGIN: z.url().default('http://localhost:5190'),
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
