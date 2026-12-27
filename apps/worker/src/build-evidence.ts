// Collects the facts about an incident once it has opened, and saves them.
import { and, count, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import type { Evidence } from '@curlprit/db/evidence'

import { compareRuns } from './compare-runs'

const { check, checkRun, evidence, incident } = schema

const COMPARED_PASSES = 5
const DAY_MS = 24 * 60 * 60_000
/** With fewer, we don't know what is normal. */
const MIN_TIMED_PASSES = 10
const SLOW_FACTOR = 3

type Check = typeof check.$inferSelect
type CheckRun = typeof checkRun.$inferSelect

/** Returns how many items were saved: none if the incident is gone, or already has its evidence. */
export async function buildEvidence(db: Db, incidentId: string): Promise<number> {
  // 1. Load the incident, its newest failed run, and the passed runs before that.
  const [found] = await db
    .select({ check, startedAt: incident.startedAt })
    .from(incident)
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(eq(incident.id, incidentId))
  if (!found) return 0
  // A job can run twice. If two run at the same time, the primary key stops the second one from saving.
  if ((await db.$count(evidence, eq(evidence.incidentId, incidentId))) > 0) return 0

  const failedRun = await db.query.checkRun.findFirst({
    where: and(eq(checkRun.checkId, found.check.id), eq(checkRun.status, 'failed')),
    orderBy: desc(checkRun.scheduledAt),
  })
  if (!failedRun) throw new Error('The incident has no failed run')
  const passes = await db.query.checkRun.findMany({
    where: passedBefore(failedRun),
    orderBy: desc(checkRun.scheduledAt),
    limit: COMPARED_PASSES,
  })

  // 2. Collect the facts.
  const items = compareRuns(failedRun, passes)

  const editedAt = found.check.updatedAt
  const passedAt = passes[0]?.startedAt
  if (passedAt && failedRun.startedAt && passedAt < editedAt && editedAt < failedRun.startedAt) {
    items.push({ kind: 'check_edit', editedAt: editedAt.toISOString() })
  }

  const responseTime = await compareResponseTime(db, failedRun)
  if (responseTime) items.push(responseTime)

  const otherChecks = await findOtherChecks(db, found.check, found.startedAt)
  if (otherChecks) items.push(otherChecks)

  // 3. Save them, numbered from 1.
  await db
    .insert(evidence)
    .values(items.map((content, index) => ({ incidentId, number: index + 1, content })))
  return items.length
}

function passedBefore({ checkId, scheduledAt }: CheckRun) {
  return and(
    eq(checkRun.checkId, checkId),
    eq(checkRun.status, 'passed'),
    lt(checkRun.scheduledAt, scheduledAt),
  )
}

/** Compares the failed run with the passed runs of the 24 hours before it. */
async function compareResponseTime(db: Db, failedRun: CheckRun): Promise<Evidence | null> {
  const { durationMs, responseStatus, errorType, scheduledAt } = failedRun
  // A refused connection, for example, has no response to time.
  const hasResponseTime = responseStatus !== null || errorType === 'timeout'
  if (durationMs === null || !hasResponseTime) return null

  const [normal] = await db
    .select({
      p50Ms: sql<number>`percentile_disc(0.5) within group (order by ${checkRun.durationMs})`,
      p95Ms: sql<number>`percentile_disc(0.95) within group (order by ${checkRun.durationMs})`,
      passCount: count(),
    })
    .from(checkRun)
    .where(
      and(
        passedBefore(failedRun),
        gte(checkRun.scheduledAt, new Date(scheduledAt.getTime() - DAY_MS)),
      ),
    )
  if (!normal || normal.passCount < MIN_TIMED_PASSES) return null
  return {
    kind: 'response_time',
    durationMs,
    ...normal,
    isSlow: durationMs > SLOW_FACTOR * normal.p95Ms,
  }
}

/** Looks at how the user's other checks are doing, to tell one broken endpoint from an outage. */
async function findOtherChecks(
  db: Db,
  { id, userId, config }: Check,
  startedAt: Date,
): Promise<Evidence | null> {
  const others = await db.query.check.findMany({
    // Only the same user's: nobody may learn about someone else's checks.
    where: and(eq(check.userId, userId), eq(check.isActive, true), ne(check.id, id)),
    orderBy: [check.name, check.id],
    with: {
      // Only the newest result of each check.
      runs: {
        where: inArray(checkRun.status, ['passed', 'failed']),
        orderBy: desc(checkRun.scheduledAt),
        limit: 1,
      },
    },
  })
  if (others.length === 0) return null

  const { host } = new URL(config.url)
  return {
    kind: 'other_checks',
    host,
    checks: others.map((other) => {
      const lastRun = other.runs[0]
      return {
        id: other.id,
        name: other.name,
        isSameHost: new URL(other.config.url).host === host,
        status:
          lastRun?.status === 'failed'
            ? 'failing'
            : // An older pass says nothing about how the check is doing now.
              lastRun && lastRun.scheduledAt >= startedAt
              ? 'passing'
              : 'not_run',
      }
    }),
  }
}
