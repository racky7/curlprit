import type { PgBoss } from 'pg-boss'

/** Queue names and payloads for the job pipeline (see the architecture doc, section 2). */
export const QUEUES = {
  runCheck: 'run-check',
} as const

export type RunCheckJob = { runId: string }

const RUN_CHECK_OPTIONS = {
  // A failed check is a result to record, not a job to retry.
  retryLimit: 0,
  // `check_run` is the history, so finished jobs are only useful for debugging.
  deleteAfterSeconds: 24 * 60 * 60,
}

export async function setUpQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
  // createQueue leaves an existing queue as it is, so changed options need this too.
  await boss.updateQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
}
