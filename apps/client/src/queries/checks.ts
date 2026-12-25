import { queryOptions } from '@tanstack/react-query'

import { ApiError, apiClient, getDataOrThrow } from '@/lib/api'
import { POLL_INTERVAL_MS, queryClient } from '@/lib/query'
import type { CreateCheckInput, UpdateCheckInput } from '@curlprit/db/checks'

export const CHECKS_QUERY_KEY = ['checks'] as const

const CHECKS_STALE_TIME_MS = 30_000

/** A check as the API returns it: dates are ISO strings. */
export type Check = NonNullable<Awaited<ReturnType<typeof fetchCheck>>>

/** A check in the list, which also has its last finished run. */
export type ListedCheck = Awaited<ReturnType<typeof fetchChecks>>[number]

/** Every check, polled for new runs while in use. */
export function checksQueryOptions() {
  return queryOptions({
    queryKey: CHECKS_QUERY_KEY,
    queryFn: fetchChecks,
    staleTime: CHECKS_STALE_TIME_MS,
    refetchInterval: POLL_INTERVAL_MS,
  })
}

export function checkQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...CHECKS_QUERY_KEY, id],
    queryFn: () => fetchCheck(id),
    staleTime: CHECKS_STALE_TIME_MS,
  })
}

/** Every check, newest first. */
export async function fetchChecks() {
  const { checks } = await getDataOrThrow(apiClient.api.checks.$get())
  return checks
}

/** Null if there is no such check, including when the id isn't a valid one (a 400). */
export async function fetchCheck(id: string) {
  try {
    const { check } = await getDataOrThrow(apiClient.api.checks[':id'].$get({ param: { id } }))
    return check
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null
    throw error
  }
}

export async function createCheck(input: CreateCheckInput) {
  const { check } = await getDataOrThrow(apiClient.api.checks.$post({ json: input }))
  await queryClient.invalidateQueries({ queryKey: CHECKS_QUERY_KEY })
  return check
}

export async function updateCheck(id: string, input: UpdateCheckInput) {
  const { check } = await getDataOrThrow(
    apiClient.api.checks[':id'].$patch({ param: { id }, json: input }),
  )
  queryClient.setQueryData(checkQueryOptions(id).queryKey, check)
  // Only the list: the check is already up to date, and an edit doesn't change its runs.
  await queryClient.invalidateQueries({ queryKey: CHECKS_QUERY_KEY, exact: true })
  return check
}

export async function deleteCheck(id: string) {
  await getDataOrThrow(apiClient.api.checks[':id'].$delete({ param: { id } }))
  // Without refetching: the deleted check's page is still open, and would turn into "not found".
  await queryClient.invalidateQueries({ queryKey: CHECKS_QUERY_KEY, refetchType: 'none' })
}
