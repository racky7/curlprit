import { relations, sql } from 'drizzle-orm'
import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import type { AssertionResult, RunErrorType } from '../checks'
import type { ResponseFields } from '../evidence'
import { check } from './checks'

/** `failed` means the monitored API is at fault; `error` means Curlprit is. */
export const checkRunStatus = pgEnum('check_run_status', [
  'pending',
  'running',
  'passed',
  'failed',
  'error',
])

/** One execution of a check. The worker fills in the nullable columns as it runs. */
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
    /** When the run was queued. After downtime, that is long after `scheduledAt`. */
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp({ withTimezone: true }),
    finishedAt: timestamp({ withTimezone: true }),
    /** The response time: from sending the request until the body is fully read. */
    durationMs: integer(),
    /** Why the run didn't pass. Null while it's unfinished, and when it passed. */
    errorType: text().$type<RunErrorType>(),
    errorMessage: text(),
    responseStatus: integer(),
    /** By lowercase name. Cookie values are masked. */
    responseHeaders: jsonb().$type<Record<string, string>>(),
    /** The start of the body. Only failed runs keep it. */
    responseBody: text(),
    /** Names and types from the whole JSON body, without its values. Null if there was no such body. */
    responseFields: jsonb().$type<ResponseFields | 'too_many'>(),
    assertionResults: jsonb().$type<AssertionResult[]>(),
  },
  (table) => [
    // Stops a check from running twice for the same time; also serves a check's run history.
    uniqueIndex('check_run_check_id_scheduled_at_unique').on(table.checkId, table.scheduledAt),
    index('check_run_unfinished_idx')
      .on(table.scheduledAt)
      .where(sql`${table.status} in ('pending', 'running')`),
  ],
)

/** Lets `db.query` load a check together with its runs. These add nothing to the database. */
export const checkRelations = relations(check, ({ many }) => ({ runs: many(checkRun) }))
export const checkRunRelations = relations(checkRun, ({ one }) => ({
  check: one(check, { fields: [checkRun.checkId], references: [check.id] }),
}))
