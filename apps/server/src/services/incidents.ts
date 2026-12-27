import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'

const { check, evidence, incident } = schema

const PAGE_SIZE = 50

/**
 * A page of a user's incidents: open ones first, then newest first. `before` is an earlier page's last
 * id.
 */
export async function listIncidents(db: Db, userId: string, before?: string) {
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
      and(
        eq(check.userId, userId),
        before
          ? sql`(${position}) < (select ${position} from ${incident} where ${incident.id} = ${before})`
          : undefined,
      ),
    )
    .orderBy(desc(isOpen), desc(incident.openedAt), desc(incident.id))
    // One extra tells whether there are more.
    .limit(PAGE_SIZE + 1)
  return { incidents: incidents.slice(0, PAGE_SIZE), hasMore: incidents.length > PAGE_SIZE }
}

/** With its check and evidence. Undefined if there is no such incident, or it is someone else's. */
export async function getIncident(db: Db, userId: string, id: string) {
  const [found] = await db
    .select({ incident, name: check.name, config: check.config })
    .from(incident)
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(and(eq(incident.id, id), eq(check.userId, userId)))
  if (!found) return
  const items = await db
    .select({ number: evidence.number, content: evidence.content })
    .from(evidence)
    .where(eq(evidence.incidentId, id))
    .orderBy(asc(evidence.number))
  const { name, config } = found
  // Not the whole config: its headers can hold credentials, and nothing here needs them.
  return {
    ...found.incident,
    check: { name, method: config.method, url: config.url },
    evidence: items,
  }
}
