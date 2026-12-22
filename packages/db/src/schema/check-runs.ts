import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

import { check } from './checks'

/** `failed` means the monitored API is at fault; `error` means Curlprit is. */
export const checkRunStatus = pgEnum('check_run_status', [
  'pending',
  'running',
  'passed',
  'failed',
  'error',
])

/** One execution of a check. */
export const checkRun = pgTable(
  'check_run',
  {
    id: uuid().primaryKey().defaultRandom(),
    checkId: uuid()
      .notNull()
      .references(() => check.id, { onDelete: 'cascade' }),
    /** When the run was due, not when it started. */
    scheduledAt: timestamp({ withTimezone: true }).notNull(),
    status: checkRunStatus().default('pending').notNull(),
  },
  (table) => [
    // Stops a check from running twice for the same time; also serves a check's run history.
    uniqueIndex('check_run_check_id_scheduled_at_unique').on(table.checkId, table.scheduledAt),
    index('check_run_unfinished_idx')
      .on(table.scheduledAt)
      .where(sql`${table.status} in ('pending', 'running')`),
  ],
)
