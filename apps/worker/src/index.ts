import { DrizzleQueryError } from 'drizzle-orm'
import { PgBoss } from 'pg-boss'

import { createDb } from '@curlprit/db'
import { createLogger } from '@curlprit/log'

import { buildEvidence } from './build-evidence'
import { env } from './env'
import { executeRun } from './execute-run'
import {
  QUEUES,
  setUpQueues,
  type BuildEvidenceJob,
  type NotifySlackJob,
  type RunCheckJob,
} from './queues'
import { startScheduler } from './scheduler'
import { sendSlackAlert } from './send-slack-alert'

const logger = createLogger({ service: 'worker' })
const { db, close: closeDatabase } = createDb(env.DATABASE_URL, {
  // Without a limit, one stuck query would stop the scheduler for good.
  statementTimeoutMs: 10_000,
})

// Jobs live in Postgres (schema `pgboss`), so there is no Redis or separate broker (ADR: Postgres for everything).
const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' })
boss.on('error', (error) => logger.error({ err: error }, 'pg-boss error'))

await boss.start()
await setUpQueues(boss)

await boss.work<RunCheckJob>(
  QUEUES.runCheck,
  {
    localConcurrency: env.RUN_CONCURRENCY,
    // Take the next job as soon as one finishes, instead of waiting for the next 2-second poll.
    burstWhenBatchFull: true,
  },
  async (jobs) => {
    const options = { allowPrivateAddresses: env.ALLOW_PRIVATE_ADDRESSES }
    for (const job of jobs) await executeRun(db, job.data.runId, logger, boss, options)
  },
)

// One outage can open many incidents at once, so this doesn't wait for the next poll either.
await boss.work<BuildEvidenceJob>(
  QUEUES.buildEvidence,
  { burstWhenBatchFull: true },
  async (jobs) => {
    for (const { data } of jobs) {
      const { incidentId } = data
      try {
        const count = await buildEvidence(db, incidentId)
        logger.info({ incidentId, count }, 'evidence built')
      } catch (error) {
        // Drizzle's message lists the query's values, which can include headers. pg-boss saves it too.
        const err = error instanceof DrizzleQueryError ? error.cause : error
        logger.error({ err, incidentId }, 'evidence failed')
        throw err
      }
    }
  },
)

await boss.work<NotifySlackJob>(QUEUES.notifySlack, { burstWhenBatchFull: true }, async (jobs) => {
  for (const { data } of jobs) {
    try {
      await sendSlackAlert(db, data, env.WEB_ORIGIN)
      logger.info(data, 'slack alert sent')
    } catch (error) {
      const err = error instanceof DrizzleQueryError ? error.cause : error
      logger.error({ err, ...data }, 'slack alert failed')
      throw err
    }
  }
})

const scheduler = startScheduler(db, boss, { tickSeconds: env.SCHEDULER_TICK_SECONDS, logger })

logger.info(
  {
    queues: Object.values(QUEUES),
    tickSeconds: env.SCHEDULER_TICK_SECONDS,
    concurrency: env.RUN_CONCURRENCY,
    allowPrivateAddresses: env.ALLOW_PRIVATE_ADDRESSES,
  },
  'worker started',
)

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'shutting down')
  await scheduler.stop()
  // Stops fetching new jobs and waits for active ones: up to 30 seconds for the longest check timeout,
  // plus time to save.
  await boss.stop({ graceful: true, timeout: 35_000 })
  await closeDatabase()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
