import { jsonb, pgTable, primaryKey, smallint, timestamp, uuid } from 'drizzle-orm/pg-core'

import type { Evidence } from '../evidence'
import { incident } from './incidents'

/** The facts collected when an incident opened. They are written once, so others can refer to them. */
export const evidence = pgTable(
  'evidence',
  {
    incidentId: uuid()
      .notNull()
      .references(() => incident.id, { onDelete: 'cascade' }),
    /** Counts from 1 within the incident. */
    number: smallint().notNull(),
    content: jsonb().$type<Evidence>().notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.incidentId, table.number] })],
)
