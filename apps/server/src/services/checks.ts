import { and, desc, eq, getTableColumns, isNull, notInArray, sql } from 'drizzle-orm'
import type * as z from 'zod'

import { schema, type Db } from '@curlprit/db'
import { createCheckSchema, type CreateCheck, type UpdateCheck } from '@curlprit/db/checks'

const { check, checkRun, incident } = schema

export type Check = typeof check.$inferSelect

export type UpdateCheckResult =
  | { status: 'updated'; check: Check }
  | { status: 'invalid'; error: z.ZodError }
  | { status: 'not-found' }

/** Every check, newest first, with its last finished run: null if there is none yet. */
export function listChecks(db: Db) {
  // Lateral, so each check reads its newest runs from the index instead of its whole history.
  const lastRun = db
    .select({ status: checkRun.status, scheduledAt: checkRun.scheduledAt })
    .from(checkRun)
    .where(and(eq(checkRun.checkId, check.id), notInArray(checkRun.status, ['pending', 'running'])))
    .orderBy(desc(checkRun.scheduledAt))
    .limit(1)
    .as('last_run')

  return db
    .select({
      ...getTableColumns(check),
      lastRun: { status: lastRun.status, scheduledAt: lastRun.scheduledAt },
    })
    .from(check)
    .leftJoinLateral(lastRun, sql`true`)
    .orderBy(desc(check.createdAt), desc(check.id))
}

export async function getCheck(db: Db, id: string): Promise<Check | undefined> {
  const [found] = await db.select().from(check).where(eq(check.id, id))
  return found
}

export async function createCheck(db: Db, input: CreateCheck): Promise<Check> {
  const [created] = await db.insert(check).values(input).returning()
  if (!created) throw new Error('Insert returned no check')
  return created
}

/** Validates the edited check as a whole. The row lock stops two edits that are only valid apart. */
export function updateCheck(db: Db, id: string, edit: UpdateCheck): Promise<UpdateCheckResult> {
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(check).where(eq(check.id, id)).for('update')
    if (!current) return { status: 'not-found' }

    const result = createCheckSchema.safeParse({ ...current, ...edit })
    if (!result.success) return { status: 'invalid', error: result.error }

    const openIncident = and(eq(incident.checkId, id), isNull(incident.resolvedAt))
    if (!result.data.isActive) {
      // A paused check has no runs, so its incident could never recover.
      await tx
        .update(incident)
        .set({ resolvedAt: new Date(), resolvedReason: 'check_paused' })
        .where(openIncident)
    }
    // The edit may be the fix, so find out right away.
    const hasOpenIncident = (await tx.$count(incident, openIncident)) > 0

    // Otherwise a new interval would only apply after the next run, up to a day away.
    const intervalChanged = result.data.intervalSeconds !== current.intervalSeconds
    const resumed = result.data.isActive && !current.isActive
    const nextRunAt = intervalChanged || resumed || hasOpenIncident ? new Date() : current.nextRunAt

    const [updated] = await tx
      .update(check)
      .set({ ...result.data, nextRunAt })
      .where(eq(check.id, id))
      .returning()
    if (!updated) throw new Error('Update returned no check')
    return { status: 'updated', check: updated }
  })
}

/** Returns false if there was no such check. */
export async function deleteCheck(db: Db, id: string): Promise<boolean> {
  const deleted = await db.delete(check).where(eq(check.id, id)).returning({ id: check.id })
  return deleted.length > 0
}
