import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { ApiError, apiClient, getDataOrThrow } from '@/lib/api'
import { POLL_INTERVAL_MS } from '@/lib/query'

import { CHECKS_QUERY_KEY } from './checks'

/** A run as listed, without its response. */
export type RunSummary = Awaited<ReturnType<typeof fetchRuns>>['runs'][number]
export type Run = NonNullable<Awaited<ReturnType<typeof fetchRun>>>

/** Runs due at `from` or later, and before `before`: ISO strings, as the API returns. */
export type RunPeriod = { from?: string; before?: string }

/** A check's runs, newest first, polled for new ones while in use. */
export function runsQueryOptions(checkId: string, { from, before }: RunPeriod = {}) {
  return infiniteQueryOptions({
    queryKey: [...CHECKS_QUERY_KEY, checkId, 'runs', { from, before }],
    queryFn: ({ pageParam }) => fetchRuns(checkId, { from, before: pageParam }),
    initialPageParam: before,
    getNextPageParam: ({ runs, hasMore }) => (hasMore ? runs.at(-1)?.scheduledAt : undefined),
    refetchInterval: POLL_INTERVAL_MS,
  })
}

/** One run with its response, polled until it finishes. */
export function runQueryOptions(checkId: string, runId: string) {
  return queryOptions({
    queryKey: [...CHECKS_QUERY_KEY, checkId, 'runs', runId],
    queryFn: () => fetchRun(checkId, runId),
    refetchInterval: ({ state }) =>
      state.data?.status === 'pending' || state.data?.status === 'running'
        ? POLL_INTERVAL_MS
        : false,
  })
}

async function fetchRuns(checkId: string, query: RunPeriod) {
  return getDataOrThrow(apiClient.api.checks[':id'].runs.$get({ param: { id: checkId }, query }))
}

/** Null if there is no such run, including when the id isn't a valid one (a 400). */
export async function fetchRun(checkId: string, runId: string) {
  try {
    const { run } = await getDataOrThrow(
      apiClient.api.checks[':id'].runs[':runId'].$get({ param: { id: checkId, runId } }),
    )
    return run
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null
    throw error
  }
}
