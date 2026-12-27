// Collects the facts about an incident once it has opened, and saves them.
import { and, desc, eq, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import type { OtherChecks } from '@curlprit/db/evidence'

import { compareRuns } from './compare-runs'

const { check, checkRun, evidence, incident } = schema

const COMPARED_PASSES = 5
const DAY_MS = 24 * 60 * 60_000
/** With fewer, the 95th percentile is just the slowest one. */
const MIN_TIMED_PASSES = 10
const SLOW_FACTOR = 3
const MAX_NAMED_CHECKS = 20

/**
 * Returns how many items were saved: none if the incident is gone, or already has its evidence. Later
 * runs don't change it.
 */
export function buildEvidence(db: Db, incidentId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ incident, check })
      .from(incident)
      .innerJoin(check, eq(check.id, incident.checkId))
      .where(eq(incident.id, incidentId))
      // Two jobs for the same incident take turns, so the second one sees what the first saved.
      .for('update', { of: incident })
    if (!found) return 0
    if ((await tx.$count(evidence, eq(evidence.incidentId, incidentId))) > 0) return 0
    const { startedAt, openedAt } = found.incident
    const { id: checkId, userId, config, updatedAt } = found.check

    const [failedRun] = await tx
      .select()
      .from(checkRun)
      .where(
        and(
          eq(checkRun.checkId, checkId),
          eq(checkRun.status, 'failed'),
          gte(checkRun.scheduledAt, startedAt),
          lte(checkRun.scheduledAt, openedAt),
        ),
      )
      .orderBy(desc(checkRun.scheduledAt))
      .limit(1)
    if (!failedRun) throw new Error('The incident has no failed run')
    const isPass = and(eq(checkRun.checkId, checkId), eq(checkRun.status, 'passed'))
    const passes = await tx
      .select()
      .from(checkRun)
      .where(and(isPass, lt(checkRun.scheduledAt, failedRun.scheduledAt)))
      .orderBy(desc(checkRun.scheduledAt))
      .limit(COMPARED_PASSES)

    const [outcome, ...changes] = compareRuns(failedRun, passes)
    if (!outcome) throw new Error('The comparison has no outcome')
    const items = [outcome]

    // A run uses the settings from when it starts, not from when it was due.
    const lastSettingsAt = passes[0]?.startedAt
    if (lastSettingsAt && updatedAt > lastSettingsAt && updatedAt <= openedAt) {
      items.push({ kind: 'check_edit', editedAt: updatedAt.toISOString() })
    }
    items.push(...changes)

    const { durationMs, responseStatus, errorType } = failedRun
    if (durationMs !== null && (responseStatus !== null || errorType === 'timeout')) {
      const percentile = (fraction: number) =>
        sql<number>`percentile_disc(${fraction}) within group (order by ${checkRun.durationMs})`
      const [timing] = await tx
        .select({
          p50Ms: percentile(0.5),
          p95Ms: percentile(0.95),
          passCount: sql<number>`count(${checkRun.durationMs})::int`,
        })
        .from(checkRun)
        .where(
          and(
            isPass,
            gte(checkRun.scheduledAt, new Date(startedAt.getTime() - DAY_MS)),
            lt(checkRun.scheduledAt, startedAt),
          ),
        )
      if (timing && timing.passCount >= MIN_TIMED_PASSES) {
        const isSlow = durationMs > SLOW_FACTOR * timing.p95Ms
        items.push({ kind: 'response_time', durationMs, ...timing, isSlow })
      }
    }

    const otherChecks = await tx.query.check.findMany({
      columns: { id: true, name: true, config: true },
      // Only the same user's: nobody may learn about someone else's checks.
      where: and(eq(check.userId, userId), eq(check.isActive, true), ne(check.id, checkId)),
      orderBy: [check.name, check.id],
      with: {
        // Only the newest result of each check.
        runs: {
          columns: { status: true, scheduledAt: true },
          where: inArray(checkRun.status, ['passed', 'failed']),
          orderBy: desc(checkRun.scheduledAt),
          limit: 1,
        },
      },
    })
    if (otherChecks.length > 0) {
      const { host } = new URL(config.url)
      const summarize = (checks: typeof otherChecks): OtherChecks => {
        const failing = checks.filter(({ runs }) => runs[0]?.status === 'failed')
        const passingCount = checks.filter(
          // An older pass says nothing about how the check is doing now.
          ({ runs: [run] }) => run?.status === 'passed' && run.scheduledAt >= startedAt,
        ).length
        return {
          failing: failing.slice(0, MAX_NAMED_CHECKS).map(({ id, name }) => ({ id, name })),
          failingCount: failing.length,
          passingCount,
          notRunCount: checks.length - failing.length - passingCount,
        }
      }
      const isSameHost = (other: (typeof otherChecks)[number]) =>
        new URL(other.config.url).host === host
      items.push({
        kind: 'other_checks',
        host,
        sameHost: summarize(otherChecks.filter(isSameHost)),
        otherHosts: summarize(otherChecks.filter((other) => !isSameHost(other))),
      })
    }

    await tx
      .insert(evidence)
      .values(items.map((content, i) => ({ incidentId, number: i + 1, content })))
    return items.length
  })
}
