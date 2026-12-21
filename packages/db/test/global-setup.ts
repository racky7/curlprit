import { fileURLToPath } from 'node:url'

import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

import { createDb } from '../src'
import { databaseName, testDatabaseUrl } from '../src/test-database'

/** Runs once before all tests: creates the test database if it's missing and migrates it. */
export default async function setup() {
  const url = testDatabaseUrl()
  await createDatabaseIfMissing(url)

  const { db, close } = createDb(url, { max: 1 })
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
  } finally {
    await close()
  }
}

async function createDatabaseIfMissing(url: string) {
  const name = databaseName(url)
  const maintenanceUrl = new URL(url)
  maintenanceUrl.pathname = '/postgres'

  const sql = postgres(maintenanceUrl.toString(), { max: 1 })
  try {
    const existing = await sql`select 1 from pg_database where datname = ${name}`
    if (existing.length === 0) await sql`create database ${sql(name)}`
  } catch (error) {
    throw new Error('Tests need a running Postgres. Check TEST_DATABASE_URL in .env.', {
      cause: error,
    })
  } finally {
    await sql.end()
  }
}
