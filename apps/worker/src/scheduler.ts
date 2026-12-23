import { and, eq, inArray, lte, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'

import { schema, type Db } from '@curlprit/db'
import type { Logger } from '@curlprit/log'

import { QUEUES, type RunCheckJob } from './queues'

const { check, checkRun } = schema

type JobQueue = Pick<PgBoss, 'insert'>

/**
 * Creates and queues a run for every check that is due, and returns how many. It all happens in one
 * transaction, so a failure leaves the checks due for the next tick.
 */
export function scheduleDueChecks(db: Db, boss: JobQueue, now: Date): Promise<number> {
  return db.transaction(async (tx) => {
    const dueChecks = await tx
      .select({ id: check.id, nextRunAt: check.nextRunAt })
      .from(check)
      .where(and(eq(check.isActive, true), lte(check.nextRunAt, now)))
      // Another worker may be scheduling some of these right now: leave those to it.
      .for('update', { skipLocked: true })
    if (dueChecks.length === 0) return 0

    const runs = await tx
      .insert(checkRun)
      .values(dueChecks.map(({ id, nextRunAt }) => ({ checkId: id, scheduledAt: nextRunAt })))
      .returning({ id: checkRun.id })

    await tx
      .update(check)
      .set({
        nextRunAt: nextRunAfter(now),
        // Keeps the current value: being scheduled isn't an edit.
        updatedAt: sql`${check.updatedAt}`,
      })
      .where(
        inArray(
          check.id,
          dueChecks.map(({ id }) => id),
        ),
      )

    const jobs = runs.map(({ id }) => ({ data: { runId: id } satisfies RunCheckJob }))
    await boss.insert(QUEUES.runCheck, jobs, { db: fromDrizzle(tx, sql) })
    return runs.length
  })
}

/**
 * The first time after `now` that is a whole number of intervals from the current `next_run_at`.
 * Late ticks therefore don't shift the schedule, and missed runs are skipped.
 */
function nextRunAfter(now: Date) {
  const secondsLate = sql`extract(epoch from ${now.toISOString()}::timestamptz - ${check.nextRunAt})`
  const intervals = sql`floor(${secondsLate} / ${check.intervalSeconds}) + 1`
  return sql`${check.nextRunAt} + make_interval(secs => ${check.intervalSeconds} * (${intervals}))`
}

type SchedulerOptions = {
  tickSeconds: number
  logger: Pick<Logger, 'info' | 'error'>
}

/** Ticks now, then again `tickSeconds` after each tick ends, so ticks never overlap. */
export function startScheduler(
  db: Db,
  boss: JobQueue,
  { tickSeconds, logger }: SchedulerOptions,
): { stop: () => Promise<void> } {
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let currentTick = tick()

  async function tick(): Promise<void> {
    try {
      const count = await scheduleDueChecks(db, boss, new Date())
      if (count > 0) logger.info({ count }, 'runs scheduled')
    } catch (error) {
      logger.error({ err: error }, 'scheduler tick failed')
    }
    if (stopped) return
    timer = setTimeout(() => {
      currentTick = tick()
    }, tickSeconds * 1000)
  }

  return {
    /** Starts no more ticks, and waits for the current one to finish. */
    async stop() {
      stopped = true
      clearTimeout(timer)
      await currentTick
    },
  }
}
