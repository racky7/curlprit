import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema'

export { schema }

/** One Postgres pool and Drizzle client. The server and the worker each create their own. */
export function createDb(
  databaseUrl: string,
  options: {
    max?: number
    /** Postgres cancels a query that takes longer, including time spent waiting for a lock. */
    statementTimeoutMs?: number
  } = {},
) {
  const sql = postgres(databaseUrl, {
    max: options.max ?? 10,
    onnotice: () => {},
    connection: {
      TimeZone: 'UTC',
      ...(options.statementTimeoutMs && { statement_timeout: options.statementTimeoutMs }),
    },
  })
  const db = drizzle(sql, { schema, casing: 'snake_case' })
  return { db, sql, close: () => sql.end() }
}

export type Db = ReturnType<typeof createDb>['db']
