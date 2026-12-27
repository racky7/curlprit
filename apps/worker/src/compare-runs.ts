// Finds what is different about a failed run, compared with the passed runs before it. No I/O.
import { isDeepStrictEqual } from 'node:util'

import type { schema } from '@curlprit/db'
import type { Change, Evidence } from '@curlprit/db/evidence'

import { readResponseFields } from './response-fields'

export type FinishedRun = Pick<
  typeof schema.checkRun.$inferSelect,
  | 'id'
  | 'scheduledAt'
  | 'errorType'
  | 'errorMessage'
  | 'responseStatus'
  | 'responseHeaders'
  | 'responseBody'
  | 'assertionResults'
>

/** Takes the passed runs newest first. The first item is always the outcome. */
export function compareRuns(failedRun: FinishedRun, passes: FinishedRun[]): Evidence[] {
  const lastPass = passes[0]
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

  const fieldChanges = findChanges(
    readResponseFields(failedRun.responseBody ?? ''),
    passes.map((pass) => readResponseFields(pass.responseBody ?? '')),
  )
  // If `$.data` is gone, so is `$.data.id`. Only the first one is worth showing.
  const topChanges = fieldChanges.filter(
    ({ name }) =>
      !fieldChanges.some(
        (other) => name.startsWith(`${other.name}.`) || name.startsWith(`${other.name}[`),
      ),
  )
  if (topChanges.length > 0) evidence.push({ kind: 'fields', changes: topChanges })

  const headerChanges = findChanges(
    failedRun.responseHeaders,
    passes.map((pass) => pass.responseHeaders),
  )
  if (headerChanges.length > 0) evidence.push({ kind: 'headers', changes: headerChanges })

  return evidence
}

type Values = Record<string, string>

/**
 * If all passed runs agree on something and the failed run doesn't, it changed. What differs between passed
 * runs, such as a date or an optional field, is normal.
 */
function findChanges(failed: Values | null, passes: (Values | null)[]): Change[] {
  const passed = passes.filter((values) => values !== null)
  // One passed run can't show what stays the same.
  if (!failed || passed.length < 2) return []

  const names = new Set([...passed, failed].flatMap((values) => Object.keys(values)))
  return [...names].flatMap((name) => {
    const before = passed[0]?.[name] ?? null
    const after = failed[name] ?? null
    const passesAgree = passed.every((values) => (values[name] ?? null) === before)
    return passesAgree && before !== after ? [{ name, before, after }] : []
  })
}
