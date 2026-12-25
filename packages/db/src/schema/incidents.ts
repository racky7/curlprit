import { sql } from 'drizzle-orm'
import {
  // Aliased to match `checks.ts`, where a table is also called `check`.
  check as constraint,
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { check } from './checks'

export const incidentResolvedReason = pgEnum('incident_resolved_reason', [
  'recovered',
  'check_paused',
])

/** One period during which a check was failing. It is open until `resolvedAt` is set. */
export const incident = pgTable(
  'incident',
  {
    id: uuid().primaryKey().defaultRandom(),
    checkId: uuid()
      .notNull()
      .references(() => check.id, { onDelete: 'cascade' }),
    /** When the oldest of the failed runs that opened it was due. */
    startedAt: timestamp({ withTimezone: true }).notNull(),
    /** When enough runs had failed. */
    openedAt: timestamp({ withTimezone: true }).notNull(),
    /** When the first of the passing runs that resolved it was due. Null if it never recovered. */
    recoveredAt: timestamp({ withTimezone: true }),
    /** When enough runs had passed, or its check was paused. */
    resolvedAt: timestamp({ withTimezone: true }),
    resolvedReason: incidentResolvedReason(),
  },
  (table) => [
    uniqueIndex('incident_open_check_id_unique')
      .on(table.checkId)
      .where(sql`${table.resolvedAt} is null`),
    index('incident_check_id_opened_at_idx').on(table.checkId, table.openedAt),
    constraint(
      'incident_resolved_with_reason',
      sql`(${table.resolvedAt} is null) = (${table.resolvedReason} is null)`,
    ),
    constraint(
      'incident_recovered_with_time',
      sql`(${table.recoveredAt} is not null) = (${table.resolvedReason} is not distinct from 'recovered')`,
    ),
  ],
)
