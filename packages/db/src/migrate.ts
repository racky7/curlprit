// Applies the migrations that DATABASE_URL doesn't have yet. Run by `bun run db:migrate` and on every deploy.
import { fileURLToPath } from 'node:url'

import { migrate } from 'drizzle-orm/postgres-js/migrator'

import { createDb } from '.'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL')

const { db, close } = createDb(url, { max: 1 })
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
} finally {
  await close()
}
