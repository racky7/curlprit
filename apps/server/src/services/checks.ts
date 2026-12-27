import { and, desc, eq, isNull, notInArray } from 'drizzle-orm'
import type * as z from 'zod'

import { schema, type Db } from '@curlprit/db'
import { createCheckSchema, type CreateCheck, type UpdateCheck } from '@curlprit/db/checks'

const { check, checkRun, incident } = schema

export type Check = typeof check.$inferSelect

export type UpdateCheckResult =
  | { status: 'updated'; check: Check }
  | { status: 'invalid'; error: z.ZodError }
  | { status: 'not-found' }

/** A user's checks, newest first, with their last finished run: null if there is none yet. */
export async function listChecks(db: Db, userId: string) {
  const checks = await db.query.check.findMany({
    where: eq(check.userId, userId),
    orderBy: [desc(check.createdAt), desc(check.id)],
    with: {
      // Only the newest finished run of each check.
      runs: {
        columns: { status: true, scheduledAt: true },
        where: notInArray(checkRun.status, ['pending', 'running']),
        orderBy: desc(checkRun.scheduledAt),
        limit: 1,
      },
    },
  })
  return checks.map(({ runs, ...fields }) => ({ ...fields, lastRun: runs[0] ?? null }))
}

/** Undefined if there is no such check, or it is someone else's. */
export async function getCheck(db: Db, userId: string, id: string): Promise<Check | undefined> {
  const [found] = await db.select().from(check).where(isOwnCheck(userId, id))
  return found
}

export async function createCheck(db: Db, userId: string, input: CreateCheck): Promise<Check> {
  const [created] = await db
    .insert(check)
    .values({ ...input, userId })
    .returning()
  if (!created) throw new Error('Insert returned no check')
  return created
}

/** Validates the edited check as a whole. The row lock stops two edits that are only valid apart. */
export function updateCheck(
  db: Db,
  userId: string,
  id: string,
  edit: UpdateCheck,
): Promise<UpdateCheckResult> {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(check).where(isOwnCheck(userId, id)).for('update')
    if (!current) return { status: 'not-found' }

    const result = createCheckSchema.safeParse({ ...current, ...edit })
    if (!result.success) return { status: 'invalid', error: result.error }

    if (!result.data.isActive) {
      // A paused check has no runs, so its incident could never recover.
      await tx
        .update(incident)
        .set({ resolvedAt: new Date(), resolvedReason: 'check_paused' })
        .where(and(eq(incident.checkId, id), isNull(incident.resolvedAt)))
    }
    // The edit may be the fix, so find out right away.
    const openIncidentCount = await tx.$count(
      incident,
      and(eq(incident.checkId, id), isNull(incident.resolvedAt)),
    )

    // Otherwise a new interval would only apply after the next run, up to a day away.
    const intervalChanged = result.data.intervalSeconds !== current.intervalSeconds
    const resumed = result.data.isActive && !current.isActive
    const nextRunAt =
      intervalChanged || resumed || openIncidentCount > 0 ? new Date() : current.nextRunAt

    const [updated] = await tx
      .update(check)
      .set({ ...result.data, nextRunAt })
      .where(eq(check.id, id))
      .returning()
    if (!updated) throw new Error('Update returned no check')
    return { status: 'updated', check: updated }
  })
}

/** Returns false if there was no such check, or it is someone else's. */
export async function deleteCheck(db: Db, userId: string, id: string): Promise<boolean> {
  const deleted = await db.delete(check).where(isOwnCheck(userId, id)).returning({ id: check.id })
  return deleted.length > 0
}

function isOwnCheck(userId: string, id: string) {
  return and(eq(check.id, id), eq(check.userId, userId))
}
