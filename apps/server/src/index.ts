import { app } from './app'
import { closeDatabase } from './lib/db'
import { env } from './lib/env'
import { logger } from './lib/logger'

const server = Bun.serve({ port: env.SERVER_PORT, fetch: app.fetch })
logger.info({ url: server.url.toString() }, 'server listening')

let shuttingDown = false
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  logger.info({ signal }, 'shutting down')
  await server.stop()
  await closeDatabase()
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
