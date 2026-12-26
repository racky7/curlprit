import { asc, desc, eq, isNull, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'

const { check, incident, notification } = schema

const PAGE_SIZE = 50

/** A page of incidents: open ones first, then newest first. `before` is an earlier page's last id. */
export async function listIncidents(db: Db, before?: string) {
  const isOpen = isNull(incident.resolvedAt)
  // The id settles the order of incidents that opened at the same moment, as in a shared outage.
  const position = sql`${isOpen}, ${incident.openedAt}, ${incident.id}`
  const incidents = await db
    .select({
      id: incident.id,
      checkName: check.name,
      startedAt: incident.startedAt,
      recoveredAt: incident.recoveredAt,
      resolvedAt: incident.resolvedAt,
      resolvedReason: incident.resolvedReason,
    })
    .from(incident)
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(
      before
        ? sql`(${position}) < (select ${position} from ${incident} where ${incident.id} = ${before})`
        : undefined,
    )
    .orderBy(desc(isOpen), desc(incident.openedAt), desc(incident.id))
    // One extra tells whether there are more.
    .limit(PAGE_SIZE + 1)
  return { incidents: incidents.slice(0, PAGE_SIZE), hasMore: incidents.length > PAGE_SIZE }
}

export async function getIncident(db: Db, id: string) {
  const [found] = await db
    .select({ incident, name: check.name, config: check.config })
    .from(incident)
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(eq(incident.id, id))
  if (!found) return
  const notifications = await db
    .select({
      type: notification.type,
      status: notification.status,
      createdAt: notification.createdAt,
      sentAt: notification.sentAt,
      error: notification.error,
    })
    .from(notification)
    .where(eq(notification.incidentId, id))
    .orderBy(asc(notification.createdAt))
  const { name, config } = found
  // Not the whole config: its headers can hold credentials, and nothing here needs them.
  return {
    ...found.incident,
    check: { name, method: config.method, url: config.url },
    notifications,
  }
}
