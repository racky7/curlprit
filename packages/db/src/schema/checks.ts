import { sql } from 'drizzle-orm'
import {
  boolean,
  // Aliased because the table below is also called `check`.
  check as constraint,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'

import { CHECK_LIMITS, CHECK_TYPES, type Assertion, type CheckConfig } from '../checks'
import { user } from './auth'

const { nameLength, intervalSeconds, timeoutMs } = CHECK_LIMITS

export const checkType = pgEnum('check_type', CHECK_TYPES)

/** One monitored request and how often to run it. Validate input with `createCheckSchema` first. */
export const check = pgTable(
  'check',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Whose check it is. Its runs and incidents belong to the same user. */
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    type: checkType().default('http').notNull(),
    /** Settings for this `type`; for `http` that is the method, URL, headers and body. */
    config: jsonb().$type<CheckConfig>().notNull(),
    assertions: jsonb().$type<Assertion[]>().default([]).notNull(),
    intervalSeconds: integer().notNull(),
    timeoutMs: integer().default(timeoutMs.default).notNull(),
    isActive: boolean().default(true).notNull(),
    /** When the scheduler should next run this check. A new check is due immediately. */
    nextRunAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('check_user_id_idx').on(table.userId),
    index('check_next_run_at_idx')
      .on(table.nextRunAt)
      .where(sql`${table.isActive}`),
    constraint(
      'check_name_length',
      sql`char_length(btrim(${table.name})) between 1 and ${sql.raw(String(nameLength.max))}`,
    ),
    constraint(
      'check_interval_range',
      sql`${table.intervalSeconds} between ${sql.raw(String(intervalSeconds.min))} and ${sql.raw(String(intervalSeconds.max))}`,
    ),
    constraint(
      'check_timeout_range',
      sql`${table.timeoutMs} between ${sql.raw(String(timeoutMs.min))} and ${sql.raw(String(timeoutMs.max))}`,
    ),
    constraint(
      'check_timeout_within_interval',
      sql`${table.timeoutMs} <= ${table.intervalSeconds} * 1000`,
    ),
  ],
)
