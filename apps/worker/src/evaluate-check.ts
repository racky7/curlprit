// Opens and resolves a check's incidents, based on its latest runs.
import { and, desc, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm'
import { fromDrizzle } from 'pg-boss'

import { schema, type Db } from '@curlprit/db'

import { QUEUES, type JobQueue, type NotifyJob } from './queues'

const { check, checkRun, incident, notification, slackConnection } = schema

const CONFIRM_AFTER_MS = 30_000

export type IncidentChange = { type: 'opened' | 'resolved'; incidentId: string }

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0]

/**
 * Call this after saving a run's result. Opens an incident when 2 of the last 3 runs failed, and
 * resolves it when the last 2 passed. When the latest run disagrees with the current state but isn't
 * enough to change it, the next run is moved forward to confirm it.
 *
 * With a `notifyQueue` and Slack on, each change also saves and queues a notification, in the same
 * transaction.
 */
export function evaluateCheck(
  db: Db,
  checkId: string,
  now: Date,
  notifyQueue: JobQueue | null = null,
): Promise<IncidentChange | null> {
  return db.transaction(async (tx) => {
    // The lock makes runs that finish together take turns, so the last one sees every result.
    const [activeCheck] = await tx
      .select({ id: check.id })
      .from(check)
      .where(and(eq(check.id, checkId), eq(check.isActive, true)))
      .for('update')
    if (!activeCheck) return null

    // An open incident is always the newest: another can't open until it's resolved.
    const [lastIncident] = await tx
      .select({ id: incident.id, resolvedAt: incident.resolvedAt })
      .from(incident)
      .where(eq(incident.checkId, checkId))
      .orderBy(desc(incident.openedAt))
      .limit(1)
    const resolvedAt = lastIncident?.resolvedAt

    const runs = await tx
      .select({ status: checkRun.status, scheduledAt: checkRun.scheduledAt })
      .from(checkRun)
      .where(
        and(
          eq(checkRun.checkId, checkId),
          // Other runs are unfinished, or failed because of Curlprit.
          inArray(checkRun.status, ['passed', 'failed']),
          // Runs from before the last incident was resolved no longer count.
          resolvedAt ? gt(checkRun.scheduledAt, resolvedAt) : undefined,
        ),
      )
      .orderBy(desc(checkRun.scheduledAt))
      .limit(3)
    const [latest, previous] = runs
    if (!latest) return null

    if (lastIncident && !resolvedAt) {
      if (latest.status === 'failed') return null
      if (previous?.status === 'passed') {
        await tx
          .update(incident)
          .set({
            recoveredAt: previous.scheduledAt,
            resolvedAt: now,
            resolvedReason: 'recovered',
          })
          .where(eq(incident.id, lastIncident.id))
        if (notifyQueue) await queueNotification(tx, notifyQueue, lastIncident.id, 'recovered')
        return { type: 'resolved', incidentId: lastIncident.id }
      }
    } else {
      const [newestFailure, ...olderFailures] = runs.filter((run) => run.status === 'failed')
      const firstFailure = olderFailures.at(-1)
      if (firstFailure) {
        const [opened] = await tx
          .insert(incident)
          .values({ checkId, startedAt: firstFailure.scheduledAt, openedAt: now })
          .returning({ id: incident.id })
        if (!opened) throw new Error('Insert returned no incident')
        if (notifyQueue) await queueNotification(tx, notifyQueue, opened.id, 'opened')
        return { type: 'opened', incidentId: opened.id }
      }
      if (newestFailure !== latest) return null
    }

    const confirmAt = new Date(now.getTime() + CONFIRM_AFTER_MS).toISOString()
    await tx
      .update(check)
      .set({
        // Never delays a check that is due sooner.
        nextRunAt: sql`least(${check.nextRunAt}, ${confirmAt}::timestamptz)`,
        // Keeps the current value: a confirmation run isn't an edit.
        updatedAt: sql`${check.updatedAt}`,
      })
      .where(eq(check.id, checkId))
    return null
  })
}

async function queueNotification(
  tx: Transaction,
  notifyQueue: JobQueue,
  incidentId: string,
  type: 'opened' | 'recovered',
): Promise<void> {
  const isSlackOn = (await tx.$count(slackConnection, isNotNull(slackConnection.channelId))) > 0
  if (!isSlackOn) return
  const [created] = await tx
    .insert(notification)
    .values({ incidentId, type })
    .returning({ id: notification.id })
  if (!created) throw new Error('Insert returned no notification')
  const job = { data: { notificationId: created.id } satisfies NotifyJob }
  await notifyQueue.insert(QUEUES.notify, [job], { db: fromDrizzle(tx, sql) })
}
