import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { ApiError, apiClient, getDataOrThrow } from '@/lib/api'

import { CHECKS_QUERY_KEY } from './checks'

/** The shortest check interval, so polling more often would rarely find anything new. */
const POLL_INTERVAL_MS = 10_000

/** A run as listed, without its response. */
export type RunSummary = Awaited<ReturnType<typeof fetchRuns>>['runs'][number]
export type Run = NonNullable<Awaited<ReturnType<typeof fetchRun>>>

/** A check's runs, newest first, polled for new ones while in use. */
export function runsQueryOptions(checkId: string) {
  return infiniteQueryOptions({
    queryKey: [...CHECKS_QUERY_KEY, checkId, 'runs'],
    queryFn: ({ pageParam }) => fetchRuns(checkId, pageParam),
    initialPageParam: undefined as string | undefined,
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

async function fetchRuns(checkId: string, before: string | undefined) {
  return getDataOrThrow(
    apiClient.api.checks[':id'].runs.$get({ param: { id: checkId }, query: { before } }),
  )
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
