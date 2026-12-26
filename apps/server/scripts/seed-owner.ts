/**
 * Creates the Owner's account from OWNER_EMAIL and OWNER_PASSWORD, or updates its password. If another
 * account was the Owner, it becomes a member. Sign-up is disabled in the API, so this is the only way to
 * make the account.
 */
import { and, eq, ne } from 'drizzle-orm'

import { schema } from '@curlprit/db'

import { auth } from '../src/lib/auth'
import { closeDatabase, db } from '../src/lib/db'
import { logger } from '../src/lib/logger'

const email = process.env.OWNER_EMAIL?.trim().toLowerCase()
const password = process.env.OWNER_PASSWORD
if (!email || !password) throw new Error('Set OWNER_EMAIL and OWNER_PASSWORD in .env')
if (password.length < 12) throw new Error('OWNER_PASSWORD must be at least 12 characters')

const ctx = await auth.$context
const hash = await ctx.password.hash(password)
const { user } = schema
const existing = await ctx.internalAdapter.findUserByEmail(email, { includeAccounts: true })

if (existing) {
  const credential = existing.accounts.find((a) => a.providerId === 'credential')
  if (credential) {
    await ctx.internalAdapter.updatePassword(existing.user.id, hash)
  } else {
    await ctx.internalAdapter.linkAccount({
      userId: existing.user.id,
      providerId: 'credential',
      accountId: existing.user.id,
      password: hash,
    })
  }
  logger.info({ email }, 'owner password updated')
} else {
  const created = await ctx.internalAdapter.createUser({
    email,
    name: 'Owner',
    emailVerified: true,
  })
  await ctx.internalAdapter.linkAccount({
    userId: created.id,
    providerId: 'credential',
    accountId: created.id,
    password: hash,
  })
  logger.info({ email }, 'owner created')
}

await db.transaction(async (tx) => {
  // First, as there can be only one Owner at any moment.
  await tx
    .update(user)
    .set({ role: 'member' })
    .where(and(eq(user.role, 'owner'), ne(user.email, email)))
  await tx.update(user).set({ role: 'owner' }).where(eq(user.email, email))
})

await closeDatabase()
