// Finds what is different about a failed run, compared with the passed runs before it. No I/O.
import { isDeepStrictEqual } from 'node:util'

import type { schema } from '@curlprit/db'
import type { Evidence, JsonType, ResponseFields } from '@curlprit/db/evidence'

/** Most changes have one cause, so a longer list doesn't say more. */
const MAX_LISTED = 20
const MAX_HEADER_LENGTH = 200

export type FinishedRun = Pick<
  typeof schema.checkRun.$inferSelect,
  | 'id'
  | 'scheduledAt'
  | 'errorType'
  | 'errorMessage'
  | 'responseStatus'
  | 'responseHeaders'
  | 'responseFields'
  | 'assertionResults'
>

/**
 * Takes the passed runs newest first. With several, anything that differs between them is known to come
 * and go, and isn't reported. The first item is always the outcome.
 */
export function compareRuns(failedRun: FinishedRun, passes: FinishedRun[]): Evidence[] {
  const [lastPass] = passes
  const evidence: Evidence[] = [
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

  const failedAssertions = failedRun.assertionResults?.filter(({ passed }) => !passed) ?? []
  if (failedAssertions.length > 0) {
    evidence.push({
      kind: 'assertions',
      failed: failedAssertions.map(({ assertion, actual, error }) => {
        const before = lastPass?.assertionResults?.find((result) =>
          isDeepStrictEqual(result.assertion, assertion),
        )
        return { assertion, actual, error, previous: before?.actual ?? null }
      }),
    })
  }

  // Any other failure means that the body didn't arrive in full.
  if (failedRun.errorType === 'assertion') {
    const fields = compareFields(
      failedRun.responseFields,
      passes.map((pass) => pass.responseFields).filter((fields) => fields !== null),
    )
    if (fields) evidence.push(fields)
  }
  if (failedRun.responseHeaders) {
    const headers = compareHeaders(
      failedRun.responseHeaders,
      passes.map((pass) => pass.responseHeaders).filter((headers) => headers !== null),
    )
    if (headers) evidence.push(headers)
  }
  return evidence
}

function compareFields(
  now: ResponseFields | 'too_many' | null,
  before: (ResponseFields | 'too_many')[],
): Evidence | null {
  // Comparing with a part of the fields would report the others as changes.
  const passes = before.filter((fields) => fields !== 'too_many')
  if (now === 'too_many' || passes.length === 0 || passes.length < before.length) return null
  if (now === null) {
    return { kind: 'fields', isJson: false, removed: [], added: [], retyped: [], omittedCount: 0 }
  }

  const typesBefore = new Map<string, JsonType[]>()
  for (const fields of passes) {
    for (const [path, types] of Object.entries(fields)) {
      typesBefore.set(path, [...new Set([...(typesBefore.get(path) ?? []), ...types])].sort())
    }
  }
  /** Whether the object or list around a path is still one. If not, that is the change to report. */
  const hasContainer = (path: string, typesAt: (path: string) => JsonType[] | undefined) => {
    const parent = path.replace(/(\.\w+|\[\*\]|\['(?:[^'\\]|\\[^])*'\])$/, '')
    return typesAt(parent)?.includes(path.endsWith('[*]') ? 'array' : 'object')
  }

  const removed = [...typesBefore]
    .filter(([path]) => !(path in now) && passes.every((fields) => path in fields))
    .filter(([path]) => hasContainer(path, (parent) => now[parent]))
    .map(([path, types]) => ({ path, types }))
  const added = Object.entries(now)
    .filter(([path]) => !typesBefore.has(path))
    .filter(([path]) => hasContainer(path, (parent) => typesBefore.get(parent)))
    .map(([path, types]) => ({ path, types }))
  const retyped = Object.entries(now).flatMap(([path, after]) => {
    const earlier = typesBefore.get(path)
    return earlier && after.some((type) => !earlier.includes(type))
      ? [{ path, before: earlier, after }]
      : []
  })

  const lists = [removed, added, retyped]
  if (lists.every((list) => list.length === 0)) return null
  return {
    kind: 'fields',
    isJson: true,
    removed: removed.slice(0, MAX_LISTED),
    added: added.slice(0, MAX_LISTED),
    retyped: retyped.slice(0, MAX_LISTED),
    omittedCount: countOmitted(lists),
  }
}

function compareHeaders(
  now: Record<string, string>,
  passes: Record<string, string>[],
): Evidence | null {
  const [newest, ...older] = passes
  if (!newest) return null

  const removed = Object.entries(newest)
    .filter(([name]) => !(name in now) && older.every((headers) => name in headers))
    .map(([name, value]) => ({ name, value: shorten(value) }))
  const added = Object.entries(now)
    .filter(([name]) => passes.every((headers) => !(name in headers)))
    .map(([name, value]) => ({ name, value: shorten(value) }))
  const changed = Object.entries(newest).flatMap(([name, before]) => {
    const after = now[name]
    // One pass can't tell a value that is always the same from one like `date`.
    const isStable = older.length > 0 && older.every((headers) => headers[name] === before)
    return isStable && after !== undefined && after !== before
      ? [{ name, before: shorten(before), after: shorten(after) }]
      : []
  })

  const lists = [removed, added, changed]
  if (lists.every((list) => list.length === 0)) return null
  return {
    kind: 'headers',
    removed: removed.slice(0, MAX_LISTED),
    added: added.slice(0, MAX_LISTED),
    changed: changed.slice(0, MAX_LISTED),
    omittedCount: countOmitted(lists),
  }
}

function countOmitted(lists: unknown[][]): number {
  return lists.reduce((count, list) => count + Math.max(0, list.length - MAX_LISTED), 0)
}

function shorten(value: string): string {
  return value.length <= MAX_HEADER_LENGTH
    ? value
    : `${value.slice(0, MAX_HEADER_LENGTH - 1).toWellFormed()}…`
}
