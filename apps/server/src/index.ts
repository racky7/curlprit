import { app } from './app'
import { closeDatabase } from './lib/db'
import { env } from './lib/env'
import { logger } from './lib/logger'

const server = Bun.serve({ port: env.SERVER_PORT, fetch: app.fetch })
logger.info('server listening', { url: server.url.toString() })

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info('shutting down', { signal })
  await server.stop()
  await closeDatabase()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
