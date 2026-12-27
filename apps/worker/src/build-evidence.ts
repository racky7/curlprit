// Collects the facts about an incident once it has opened, and saves them.
import { isDeepStrictEqual } from 'node:util'

import { and, count, desc, eq, gte, inArray, lt, ne, sql } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import type { Change, Evidence } from '@curlprit/db/evidence'

const { check, checkRun, evidence, incident } = schema

const COMPARED_PASSES = 5
const DAY_MS = 24 * 60 * 60_000
/** With fewer, we don't know what is normal. */
const MIN_TIMED_PASSES = 10
const SLOW_FACTOR = 3

type CheckRun = typeof checkRun.$inferSelect

/** Returns how many items were saved: none if the incident is gone, or already has its evidence. */
export async function buildEvidence(db: Db, incidentId: string): Promise<number> {
  const [found] = await db
    .select({ check, startedAt: incident.startedAt })
    .from(incident)
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(eq(incident.id, incidentId))
  if (!found) return 0
  // A job can run twice. If two run at the same time, the primary key stops the second one from saving.
  if ((await db.$count(evidence, eq(evidence.incidentId, incidentId))) > 0) return 0
  const { id: checkId, userId, config, updatedAt: editedAt } = found.check

  // The runs to compare: the newest failure, and the last passes before it.
  const failedRun = await db.query.checkRun.findFirst({
    where: and(eq(checkRun.checkId, checkId), eq(checkRun.status, 'failed')),
    orderBy: desc(checkRun.scheduledAt),
  })
  if (!failedRun) throw new Error('The incident has no failed run')
  const passes = await db.query.checkRun.findMany({
    where: and(
      eq(checkRun.checkId, checkId),
      eq(checkRun.status, 'passed'),
      lt(checkRun.scheduledAt, failedRun.scheduledAt),
    ),
    orderBy: desc(checkRun.scheduledAt),
    limit: COMPARED_PASSES,
  })
  const lastPass = passes[0]

  // What failed, and when did it last work?
  const items: Evidence[] = [
    {
      kind: 'outcome',
      runId: failedRun.id,
      errorType: failedRun.errorType,
      errorMessage: failedRun.errorMessage,
      status: failedRun.responseStatus,
      lastPass: lastPass
        ? {
            runId: lastPass.id,
            scheduledAt: lastPass.scheduledAt.toISOString(),
            status: lastPass.responseStatus,
          }
        : null,
    },
  ]

  // Which assertions failed, and what was the value before?
  const failedAssertions = failedRun.assertionResults?.filter(({ passed }) => !passed) ?? []
  if (failedAssertions.length > 0) {
    items.push({
      kind: 'assertions',
      failed: failedAssertions.map(({ assertion, actual, error }) => {
        const before = lastPass?.assertionResults?.find((result) =>
          isDeepStrictEqual(result.assertion, assertion),
        )
        return { assertion, actual, error, previous: before?.actual ?? null }
      }),
    })
  }

  const fieldChanges = findFieldChanges(failedRun, passes)
  if (fieldChanges.length > 0) items.push({ kind: 'fields', changes: fieldChanges })

  const headerChanges = findHeaderChanges(failedRun, passes)
  if (headerChanges.length > 0) items.push({ kind: 'headers', changes: headerChanges })

  // Was the check edited between the last pass and the failure?
  if (
    lastPass?.startedAt &&
    failedRun.startedAt &&
    lastPass.startedAt < editedAt &&
    editedAt < failedRun.startedAt
  ) {
    items.push({ kind: 'check_edit', editedAt: editedAt.toISOString() })
  }

  // Was it slower than the passes of the 24 hours before? Without a response, there is nothing to time.
  const { durationMs, responseStatus, errorType } = failedRun
  if (durationMs !== null && (responseStatus !== null || errorType === 'timeout')) {
    const dayBefore = new Date(failedRun.scheduledAt.getTime() - DAY_MS)
    const [normal] = await db
      .select({
        p50Ms: sql<number>`percentile_disc(0.5) within group (order by ${checkRun.durationMs})`,
        p95Ms: sql<number>`percentile_disc(0.95) within group (order by ${checkRun.durationMs})`,
        passCount: count(),
      })
      .from(checkRun)
      .where(
        and(
          eq(checkRun.checkId, checkId),
          eq(checkRun.status, 'passed'),
          gte(checkRun.scheduledAt, dayBefore),
          lt(checkRun.scheduledAt, failedRun.scheduledAt),
        ),
      )
    if (normal && normal.passCount >= MIN_TIMED_PASSES) {
      const isSlow = durationMs > SLOW_FACTOR * normal.p95Ms
      items.push({ kind: 'response_time', durationMs, ...normal, isSlow })
    }
  }

  // Are the user's other checks failing too?
  const others = await db.query.check.findMany({
    // Only the same user's: nobody may learn about someone else's checks.
    where: and(eq(check.userId, userId), eq(check.isActive, true), ne(check.id, checkId)),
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
  if (others.length > 0) {
    const { host } = new URL(config.url)
    items.push({
      kind: 'other_checks',
      host,
      checks: others.map(({ id, name, config: otherConfig, runs: [lastRun] }) => ({
        id,
        name,
        isSameHost: new URL(otherConfig.url).host === host,
        status:
          lastRun?.status === 'failed'
            ? 'failing'
            : // An older pass says nothing about how the check is doing now.
              lastRun && lastRun.scheduledAt >= found.startedAt
              ? 'passing'
              : 'not_run',
      })),
    })
  }

  await db
    .insert(evidence)
    .values(items.map((content, index) => ({ incidentId, number: index + 1, content })))
  return items.length
}

/** Finds headers that were the same in all passed runs, and are different in the failed run. */
function findHeaderChanges(failedRun: CheckRun, passes: CheckRun[]): Change[] {
  const now = failedRun.responseHeaders
  const before = passes.map((pass) => pass.responseHeaders ?? {})
  // One passed run can't show which headers stay the same.
  if (!now || before.length < 2) return []

  const changes: Change[] = []
  const names = new Set([...before, now].flatMap((headers) => Object.keys(headers)))
  for (const name of names) {
    const oldValue = before[0]?.[name]
    const newValue = now[name]
    // A header like `date` is different every time, so it says nothing.
    const wasStable = before.every((headers) => headers[name] === oldValue)
    if (wasStable && newValue !== oldValue) {
      changes.push({ name, before: oldValue ?? null, after: newValue ?? null })
    }
  }
  return changes
}

/** Finds JSON fields that had the same type in all passed runs, and are different in the failed run. */
function findFieldChanges(failedRun: CheckRun, passes: CheckRun[]): Change[] {
  const now = readFieldTypes(failedRun.responseBody)
  const before = passes
    .map((pass) => readFieldTypes(pass.responseBody))
    .filter((fields) => fields !== null)
  // One passed run can't show which fields are always there.
  if (!now || before.length < 2) return []

  const changes: Change[] = []
  const paths = new Set([...before, now].flatMap((fields) => Object.keys(fields)))
  for (const path of paths) {
    // If `$.data` is gone, so is `$.data.id`. Only the first one is worth showing.
    const isInsideChange = changes.some(
      ({ name }) => path.startsWith(`${name}.`) || path.startsWith(`${name}[`),
    )
    if (isInsideChange) continue

    const oldType = before[0]?.[path]
    const newType = now[path]
    // An optional field is only there sometimes, so it says nothing.
    const wasStable = before.every((fields) => fields[path] === oldType)
    if (wasStable && newType !== oldType) {
      changes.push({ name: path, before: oldType ?? null, after: newType ?? null })
    }
  }
  return changes
}

/**
 * Lists the fields of a JSON body with their types, or returns null if it isn't JSON. Paths look like those
 * in assertions: `$` is the whole body, and `[*]` is any item of a list. `{ "id": 5, "tags": ["a", null] }`
 * becomes `{ "$": "object", "$.id": "number", "$.tags": "array", "$.tags[*]": "null or string" }`.
 */
function readFieldTypes(body: string | null): Record<string, string> | null {
  const types: Record<string, Set<string>> = {}

  /** Adds the type of a value, then does the same for everything inside it. */
  function addTypes(path: string, value: unknown) {
    const found = (types[path] ??= new Set())
    if (value === null) {
      found.add('null')
    } else if (Array.isArray(value)) {
      found.add('array')
      for (const item of value) addTypes(`${path}[*]`, item)
    } else if (typeof value === 'object') {
      found.add('object')
      for (const [name, child] of Object.entries(value)) addTypes(`${path}.${name}`, child)
    } else {
      found.add(typeof value)
    }
  }

  try {
    addTypes('$', JSON.parse(body ?? ''))
  } catch {
    return null
  }
  return Object.fromEntries(
    Object.entries(types).map(([path, found]) => [path, [...found].sort().join(' or ')]),
  )
}
