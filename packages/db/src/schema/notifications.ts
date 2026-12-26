import { sql } from 'drizzle-orm'
import {
  // Aliased to match `checks.ts`, where a table is also called `check`.
  check as constraint,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

import { incident } from './incidents'

export const notificationType = pgEnum('notification_type', ['opened', 'recovered'])
export const notificationStatus = pgEnum('notification_status', ['pending', 'sent', 'failed'])

/** One Slack message about an incident, saved with the change it reports and sent afterwards. */
export const notification = pgTable(
  'notification',
  {
    id: uuid().primaryKey().defaultRandom(),
    incidentId: uuid()
      .notNull()
      .references(() => incident.id, { onDelete: 'cascade' }),
    type: notificationType().notNull(),
    status: notificationStatus().default('pending').notNull(),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    sentAt: timestamp({ withTimezone: true }),
    /** Why it couldn't be sent, once there are no more tries. */
    error: text(),
    /** Where it was posted, and Slack's id for it there: replies need both. */
    slackChannelId: text(),
    slackTs: text(),
    /** The workspace it's in. Null for messages sent before this was saved. */
    slackTeamId: text(),
  },
  (table) => [
    // Repeated failures can't alert twice.
    uniqueIndex('notification_incident_id_type_unique').on(table.incidentId, table.type),
    constraint(
      'notification_sent_with_message',
      sql`num_nonnulls(${table.sentAt}, ${table.slackChannelId}, ${table.slackTs}) = case when ${table.status} = 'sent' then 3 else 0 end`,
    ),
    constraint(
      'notification_failed_with_error',
      sql`(${table.status} = 'failed') = (${table.error} is not null)`,
    ),
  ],
)
