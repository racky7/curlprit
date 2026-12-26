import { PgBoss, type JobWithMetadata } from 'pg-boss'

import { createDb } from '@curlprit/db'
import { createLogger } from '@curlprit/log'

import { env, slackConfig } from './env'
import { executeRun } from './execute-run'
import { QUEUES, setUpQueues, type NotifyJob, type RunCheckJob } from './queues'
import { startScheduler } from './scheduler'
import { sendNotification } from './send-notification'

const logger = createLogger({ service: 'worker' })
// A local constant, so the handler that uses it knows it's set.
const slack = slackConfig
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
    for (const job of jobs) await executeRun(db, job.data.runId, logger, slack && boss)
  },
)

if (slack) {
  const { WEB_ORIGIN: webOrigin } = env
  await boss.work(
    QUEUES.notify,
    { includeMetadata: true },
    async (jobs: JobWithMetadata<NotifyJob>[]) => {
      for (const { data, retryCount, retryLimit } of jobs) {
        const isLastTry = retryCount >= retryLimit
        await sendNotification(db, data.notificationId, { slack, webOrigin, isLastTry, logger })
      }
    },
  )
}

const scheduler = startScheduler(db, boss, { tickSeconds: env.SCHEDULER_TICK_SECONDS, logger })

logger.info(
  {
    queues: Object.values(QUEUES),
    tickSeconds: env.SCHEDULER_TICK_SECONDS,
    concurrency: env.RUN_CONCURRENCY,
    slack: slack ? 'on' : 'off',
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
