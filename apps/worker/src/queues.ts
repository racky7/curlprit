import type { PgBoss } from 'pg-boss'

/** Queue names and payloads for the job pipeline (see the architecture doc, section 2). */
export const QUEUES = {
  runCheck: 'run-check',
  notify: 'notify',
} as const

export type RunCheckJob = { runId: string }
export type NotifyJob = { notificationId: string }

/** All that's needed to add jobs, so tests can pass their own. */
export type JobQueue = Pick<PgBoss, 'insert'>

const RUN_CHECK_OPTIONS = {
  // A failed check is a result to record, not a job to retry.
  retryLimit: 0,
  // `check_run` is the history, so finished jobs are only useful for debugging.
  deleteAfterSeconds: 24 * 60 * 60,
}

const NOTIFY_OPTIONS = {
  // Waits 5 to 10 seconds, then about twice as long each time up to 5 minutes: half an hour in all.
  retryLimit: 10,
  retryDelay: 5,
  retryBackoff: true,
  retryDelayMax: 5 * 60,
  // Only one job runs at a time, so one lost in a crash holds up the rest until it expires.
  expireInSeconds: 60,
  deleteAfterSeconds: 24 * 60 * 60,
}

export async function setUpQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
  // `singleton` hands out one job at a time, across all workers. It can't be changed later.
  await boss.createQueue(QUEUES.notify, { ...NOTIFY_OPTIONS, policy: 'singleton' })
  // createQueue leaves an existing queue as it is, so changed options need this too.
  await boss.updateQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
  await boss.updateQueue(QUEUES.notify, NOTIFY_OPTIONS)
}
