import { sql } from 'drizzle-orm'
import {
  // Aliased to match `checks.ts`, where a table is also called `check`.
  check as constraint,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

/** The Slack workspace and channel that get the alerts. At most one row; alerts need a channel. */
export const slackConnection = pgTable(
  'slack_connection',
  {
    id: integer().primaryKey().default(1),
    /** From `encryptSecret`, as `slack.bot_token`. Never send it to the client. */
    botTokenEncrypted: text().notNull(),
    /** The token's last 4 characters, to recognise it by. */
    tokenHint: text().notNull(),
    teamId: text().notNull(),
    teamName: text().notNull(),
    channelId: text(),
    channelName: text(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    constraint('slack_connection_single_row', sql`${table.id} = 1`),
    constraint(
      'slack_connection_channel_with_name',
      sql`(${table.channelId} is null) = (${table.channelName} is null)`,
    ),
  ],
)
