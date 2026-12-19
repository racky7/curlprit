import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'

import { schema } from '@curlprit/db'

import { db } from './db'
import { env } from './env'

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  // v1 has one Owner account, created by scripts/seed-owner.ts. Nobody can sign up (FR-11.1).
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
})

export type Session = typeof auth.$Infer.Session
