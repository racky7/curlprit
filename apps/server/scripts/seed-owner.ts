/**
 * Creates the single Owner account from OWNER_EMAIL and OWNER_PASSWORD, or updates its password.
 * Sign-up is disabled in the API, so this is the only way to make the account.
 */
import { auth } from '../src/lib/auth'
import { closeDatabase } from '../src/lib/db'
import { logger } from '../src/lib/logger'

const email = process.env.OWNER_EMAIL?.trim().toLowerCase()
const password = process.env.OWNER_PASSWORD
if (!email || !password) throw new Error('Set OWNER_EMAIL and OWNER_PASSWORD in .env')
if (password.length < 12) throw new Error('OWNER_PASSWORD must be at least 12 characters')

const ctx = await auth.$context
const hash = await ctx.password.hash(password)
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
  const user = await ctx.internalAdapter.createUser({ email, name: 'Owner', emailVerified: true })
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: hash,
  })
  logger.info({ email }, 'owner created')
}

await closeDatabase()
