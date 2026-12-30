import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

import { user } from './auth'

/** A Slack channel that hears about all of a user's incidents. */
export const slackChannel = pgTable(
  'slack_channel',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** What the user calls it. Slack decides where the messages go, by the URL. */
    name: text().notNull(),
    /** Anyone who has it can post to the channel. Never send it to the client or log it. */
    webhookUrl: text().notNull(),
    /** Why the latest try to send an alert failed. Null once one is sent. */
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('slack_channel_user_id_idx').on(table.userId)],
)
