// What Curlprit found out about an incident, as facts for people and, later, the AI.
// Keep this file free of database imports: the client uses it too, through `@curlprit/db/evidence`.
import type { AssertionResult, RunErrorType } from './checks'

export type JsonType = 'array' | 'boolean' | 'null' | 'number' | 'object' | 'string'

/**
 * The types found at each path of a JSON body, such as `{ "$.items[*].id": ["string"] }`. The items of a
 * list share a path, so one can have several types.
 */
export type ResponseFields = Record<string, JsonType[]>

/** A check as it was called at the time. It may have been renamed or deleted since. */
export type NamedCheck = { id: string; name: string }

/** How other checks were doing when the incident opened. */
export type OtherChecks = {
  /** Those whose newest run failed. Only the first 20 are named. */
  failing: NamedCheck[]
  failingCount: number
  /** Those that passed since the incident started. */
  passingCount: number
  /** Those that may be failing too: they passed before it started, or never ran. */
  notRunCount: number
}

/** One fact about an incident. Times are ISO strings. */
export type Evidence =
  | {
      kind: 'outcome'
      runId: string
      errorType: RunErrorType | null
      errorMessage: string | null
      status: number | null
      /** The newest passed run before it, or null if the check never passed. */
      lastPass: { runId: string; scheduledAt: string; status: number | null } | null
    }
  /** The check was changed after it last passed. */
  | { kind: 'check_edit'; editedAt: string }
  | {
      kind: 'assertions'
      failed: (Omit<AssertionResult, 'passed'> & {
        /** The value when the check last passed, or null if that isn't known. */
        previous: string | null
      })[]
    }
  | {
      kind: 'fields'
      /** False if passing runs had a JSON body and this one didn't. The lists are empty then. */
      isJson: boolean
      removed: { path: string; types: JsonType[] }[]
      added: { path: string; types: JsonType[] }[]
      retyped: { path: string; before: JsonType[]; after: JsonType[] }[]
      /** Changes left out to keep the lists short. */
      omittedCount: number
    }
  | {
      kind: 'headers'
      removed: { name: string; value: string }[]
      added: { name: string; value: string }[]
      changed: { name: string; before: string; after: string }[]
      omittedCount: number
    }
  | {
      kind: 'response_time'
      durationMs: number
      /** Of the passed runs in the 24 hours before the incident. */
      p50Ms: number
      p95Ms: number
      passCount: number
      isSlow: boolean
    }
  | { kind: 'other_checks'; host: string; sameHost: OtherChecks; otherHosts: OtherChecks }
