import { and, desc, eq, getTableColumns, gte, lt } from 'drizzle-orm'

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

/** Without the response's field names, which only the worker uses. */
export async function getRun(db: Db, userId: string, checkId: string, runId: string) {
  const { responseFields: _, ...columns } = getTableColumns(checkRun)
  const [run] = await db
    .select(columns)
    .from(checkRun)
    .innerJoin(check, eq(check.id, checkRun.checkId))
    .where(and(eq(check.userId, userId), eq(checkRun.checkId, checkId), eq(checkRun.id, runId)))
  return run
}
