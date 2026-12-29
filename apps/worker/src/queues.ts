import type { PgBoss } from 'pg-boss'

/** Queue names and payloads for the job pipeline (see the architecture doc, section 2). */
export const QUEUES = {
  runCheck: 'run-check',
  buildEvidence: 'build-evidence',
  notifySlack: 'notify-slack',
} as const

export type RunCheckJob = { runId: string }
export type BuildEvidenceJob = { incidentId: string }
/** One message to one channel, so a retry never repeats it in the others. */
export type NotifySlackJob = {
  channelId: string
  incidentId: string
  event: 'opened' | 'recovered'
}

/** All that's needed to add jobs, so tests can pass their own. */
export type JobQueue = Pick<PgBoss, 'insert'>

const RUN_CHECK_OPTIONS = {
  // A failed check is a result to record, not a job to retry.
  retryLimit: 0,
  // `check_run` is the history, so finished jobs are only useful for debugging.
  deleteAfterSeconds: 24 * 60 * 60,
}

const BUILD_EVIDENCE_OPTIONS = {
  // Only the database can fail here. Waits 5 to 10 seconds, then about twice as long each time.
  retryLimit: 5,
  retryDelay: 5,
  retryBackoff: true,
  // Each query is cancelled after 10 seconds, so a job this old was lost in a crash.
  expireInSeconds: 60,
  deleteAfterSeconds: 24 * 60 * 60,
}

const NOTIFY_SLACK_OPTIONS = {
  // Waits 5 to 10 seconds, then about twice as long each time: 20 to 40 minutes in all.
  retryLimit: 8,
  retryDelay: 5,
  retryBackoff: true,
  // Slack gets 10 seconds to answer, so a job this old was lost in a crash.
  expireInSeconds: 60,
  deleteAfterSeconds: 24 * 60 * 60,
}

export async function setUpQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
  await boss.createQueue(QUEUES.buildEvidence, BUILD_EVIDENCE_OPTIONS)
  await boss.createQueue(QUEUES.notifySlack, NOTIFY_SLACK_OPTIONS)
  // createQueue leaves an existing queue as it is, so changed options need this too.
  await boss.updateQueue(QUEUES.runCheck, RUN_CHECK_OPTIONS)
  await boss.updateQueue(QUEUES.buildEvidence, BUILD_EVIDENCE_OPTIONS)
  await boss.updateQueue(QUEUES.notifySlack, NOTIFY_SLACK_OPTIONS)
}
