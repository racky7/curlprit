// The Postgres database that integration tests use. Never import this outside tests.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

import { schema, type Db } from '.'

const ROOT_ENV_FILE = fileURLToPath(new URL('../../../.env', import.meta.url))
const DEFAULT_URL = 'postgres://localhost:5432/curlprit_test'

/**
 * TEST_DATABASE_URL from the environment or the root .env. Tests delete rows, so any database whose
 * name doesn't end in `_test` is refused.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? readRootEnv().TEST_DATABASE_URL ?? DEFAULT_URL
  const name = databaseName(url)
  if (!/^\w+_test$/.test(name)) {
    throw new Error(`Tests delete data: TEST_DATABASE_URL must end in "_test", got "${name}"`)
  }
  return url
}

export function databaseName(url: string): string {
  return new URL(url).pathname.slice(1)
}

/** A user to own a test's checks. It stays in the database, so it may exist already. */
export async function insertTestUser(db: Pick<Db, 'insert'>, id = 'test-user'): Promise<string> {
  await db
    .insert(schema.user)
    .values({ id, name: id, email: `${id}@example.com` })
    .onConflictDoNothing()
  return id
}

function readRootEnv(): NodeJS.Dict<string> {
  return existsSync(ROOT_ENV_FILE) ? parseEnv(readFileSync(ROOT_ENV_FILE, 'utf8')) : {}
}
