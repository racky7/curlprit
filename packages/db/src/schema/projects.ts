// Monitoring domain. Day 1 of the build plan adds environments, secrets, checks, runs,
// incidents, evidence and investigations (see the data model in the architecture doc).
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const project = pgTable('project', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
})
