import { and, desc, eq, getTableColumns, gte, inArray, lt, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'

const { check, checkRun } = schema

const PAGE_SIZE = 50

/**
 * A page of a check's runs, newest first, without the large fields. `before` continues after an
 * earlier page: unlike page numbers, it isn't thrown off by new runs arriving at the top. `from` leaves
 * out runs due earlier than that.
 */
export async function listRuns(
  db: Db,
  userId: string,
  checkId: string,
  { from, before }: { from?: Date; before?: Date } = {},
) {
  const runs = await db
    .select({
      id: checkRun.id,
      scheduledAt: checkRun.scheduledAt,
      status: checkRun.status,
      durationMs: checkRun.durationMs,
      errorMessage: checkRun.errorMessage,
      responseStatus: checkRun.responseStatus,
    })
    .from(checkRun)
    .innerJoin(check, eq(check.id, checkRun.checkId))
    .where(
      and(
        eq(check.userId, userId),
        eq(checkRun.checkId, checkId),
        from && gte(checkRun.scheduledAt, from),
        before && lt(checkRun.scheduledAt, before),
      ),
    )
    .orderBy(desc(checkRun.scheduledAt))
    // One extra tells whether there are more.
    .limit(PAGE_SIZE + 1)
  return { runs: runs.slice(0, PAGE_SIZE), hasMore: runs.length > PAGE_SIZE }
}

export async function getRun(db: Db, userId: string, checkId: string, runId: string) {
  const [run] = await db
    .select(getTableColumns(checkRun))
    .from(checkRun)
    .innerJoin(check, eq(check.id, checkRun.checkId))
    .where(and(eq(check.userId, userId), eq(checkRun.checkId, checkId), eq(checkRun.id, runId)))
  return run
}

/** How each period is split into bars. */
const STATS_PERIODS = {
  '24h': { barCount: 48, barSeconds: 30 * 60 },
  '7d': { barCount: 42, barSeconds: 4 * 60 * 60 },
  '30d': { barCount: 30, barSeconds: 24 * 60 * 60 },
}

/**
 * How a check did over a period: its response times, and its passed and failed runs as equal bars,
 * oldest first. Runs that ended in an `error` are left out: that is Curlprit's fault. Bars start at
 * whole multiples of their length, so they stay in place as time passes, and the last one is still
 * filling up.
 */
export async function getCheckStats(
  db: Db,
  userId: string,
  checkId: string,
  period: keyof typeof STATS_PERIODS,
) {
  const { barCount, barSeconds } = STATS_PERIODS[period]
  const barMs = barSeconds * 1_000
  const lastBarStart = Math.floor(Date.now() / barMs) * barMs
  const firstBarStart = lastBarStart - (barCount - 1) * barMs

  // The start of the bar that a run falls in.
  const startsAt =
    sql`date_bin(make_interval(secs => ${barSeconds}), ${checkRun.scheduledAt}, 'epoch')`
      .mapWith(checkRun.scheduledAt)
      .as('starts_at')
  const counts = await db
    .select({
      startsAt,
      passed: sql`count(*) filter (where ${checkRun.status} = 'passed')`.mapWith(Number),
      failed: sql`count(*) filter (where ${checkRun.status} = 'failed')`.mapWith(Number),
    })
    .from(checkRun)
    .innerJoin(check, eq(check.id, checkRun.checkId))
    .where(
      and(
        eq(check.userId, userId),
        eq(checkRun.checkId, checkId),
        inArray(checkRun.status, ['passed', 'failed']),
        gte(checkRun.scheduledAt, new Date(firstBarStart)),
      ),
    )
    .groupBy(startsAt)

  // Each is the response time of a real run. Only passed runs: a quick error or a timeout says
  // nothing about how fast the API normally is.
  const [responseTimes] = await db
    .select({
      p50: sql<number | null>`percentile_disc(0.5) within group (order by ${checkRun.durationMs})`,
      p95: sql<number | null>`percentile_disc(0.95) within group (order by ${checkRun.durationMs})`,
      p99: sql<number | null>`percentile_disc(0.99) within group (order by ${checkRun.durationMs})`,
    })
    .from(checkRun)
    .innerJoin(check, eq(check.id, checkRun.checkId))
    .where(
      and(
        eq(check.userId, userId),
        eq(checkRun.checkId, checkId),
        eq(checkRun.status, 'passed'),
        gte(checkRun.scheduledAt, new Date(firstBarStart)),
      ),
    )
  if (!responseTimes) throw new Error('Aggregate returned no row')

  // The bars query returns nothing for a bar without runs, so build every bar here.
  const countsByStart = new Map(counts.map((count) => [count.startsAt.getTime(), count]))
  const bars = Array.from({ length: barCount }, (_, index) => {
    const start = firstBarStart + index * barMs
    const count = countsByStart.get(start)
    return {
      startsAt: new Date(start),
      endsAt: new Date(start + barMs),
      passed: count?.passed ?? 0,
      failed: count?.failed ?? 0,
    }
  })
  return { bars, responseTimes }
}
