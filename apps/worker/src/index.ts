import { PgBoss } from 'pg-boss'

import { createDb } from '@curlprit/db'
import { createLogger } from '@curlprit/log'

import { env } from './env'
import { QUEUES, setUpQueues, type RunCheckJob } from './queues'
import { startScheduler } from './scheduler'

const logger = createLogger({ service: 'worker' })
const { db, close: closeDatabase } = createDb(env.DATABASE_URL)

// Jobs live in Postgres (schema `pgboss`), so there is no Redis or separate broker (ADR: Postgres for everything).
const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' })
boss.on('error', (error) => logger.error({ err: error }, 'pg-boss error'))

await boss.start()
await setUpQueues(boss)

// There is no runner yet: jobs are only logged, and their runs stay pending.
await boss.work<RunCheckJob>(QUEUES.runCheck, async (jobs) => {
  for (const job of jobs) {
    logger.info({ jobId: job.id, ...job.data }, 'run-check received')
  }
})

const scheduler = startScheduler(db, boss, { tickSeconds: env.SCHEDULER_TICK_SECONDS, logger })

logger.info(
  { queues: Object.values(QUEUES), tickSeconds: env.SCHEDULER_TICK_SECONDS },
  'worker started',
)

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'shutting down')
  await scheduler.stop()
  // Stops fetching new jobs and waits for active ones to finish.
  await boss.stop({ graceful: true })
  await closeDatabase()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
