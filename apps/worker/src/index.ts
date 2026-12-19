import { PgBoss } from 'pg-boss'
import * as z from 'zod'

import { createLogger } from '@curlprit/log'

import { QUEUES, type RunCheckJob } from './queues'

const env = z.object({ DATABASE_URL: z.url() }).parse(process.env)

const logger = createLogger({ service: 'worker' })

// Jobs live in Postgres (schema `pgboss`), so there is no Redis or separate broker (ADR: Postgres for everything).
const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: 'pgboss' })
boss.on('error', (error) => logger.error('pg-boss error', { err: error }))

await boss.start()
await boss.createQueue(QUEUES.runCheck)

// The runner lands on day 2 of the build plan; for now the worker only logs what it receives.
await boss.work<RunCheckJob>(QUEUES.runCheck, async (jobs) => {
  for (const job of jobs) {
    logger.info('run-check received', { jobId: job.id, ...job.data })
  }
})

logger.info('worker started', { queues: Object.values(QUEUES) })

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info('shutting down', { signal })
  // Stops fetching new jobs and waits for active ones to finish.
  await boss.stop({ graceful: true })
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
