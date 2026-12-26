import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'

import { ApiError, apiClient, getDataOrThrow } from '@/lib/api'
import { POLL_INTERVAL_MS } from '@/lib/query'

const INCIDENTS_QUERY_KEY = ['incidents'] as const

/** An incident as listed. */
export type IncidentSummary = Awaited<ReturnType<typeof fetchIncidents>>['incidents'][number]
export type Incident = NonNullable<Awaited<ReturnType<typeof fetchIncident>>>

/** Open incidents first, then newest first, polled for changes while in use. */
export function incidentsQueryOptions() {
  return infiniteQueryOptions({
    queryKey: INCIDENTS_QUERY_KEY,
    queryFn: ({ pageParam }) => fetchIncidents(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: ({ incidents, hasMore }) => (hasMore ? incidents.at(-1)?.id : undefined),
    refetchInterval: POLL_INTERVAL_MS,
  })
}

/** One incident with its check, polled until it is resolved and Slack has been told. */
export function incidentQueryOptions(id: string) {
  return queryOptions({
    queryKey: [...INCIDENTS_QUERY_KEY, id],
    queryFn: () => fetchIncident(id),
    refetchInterval: ({ state: { data } }) => {
      const isWaiting = data?.notifications.some(({ status }) => status === 'pending')
      return data?.resolvedAt === null || isWaiting ? POLL_INTERVAL_MS : false
    },
  })
}

async function fetchIncidents(before: string | undefined) {
  return getDataOrThrow(apiClient.api.incidents.$get({ query: { before } }))
}

/** Null if there is no such incident, including when the id isn't a valid one (a 400). */
export async function fetchIncident(id: string) {
  try {
    const { incident } = await getDataOrThrow(
      apiClient.api.incidents[':id'].$get({ param: { id } }),
    )
    return incident
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) return null
    throw error
  }
}
