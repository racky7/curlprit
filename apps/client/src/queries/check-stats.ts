import { queryOptions } from '@tanstack/react-query'

import { apiClient, getDataOrThrow } from '@/lib/api'

import { CHECKS_QUERY_KEY } from './checks'

export const STATS_PERIODS = [
  { value: '24h', title: 'Last 24 hours', startLabel: '24 hours ago' },
  { value: '7d', title: 'Last 7 days', startLabel: '7 days ago' },
  { value: '30d', title: 'Last 30 days', startLabel: '30 days ago' },
] as const

export type StatsPeriod = (typeof STATS_PERIODS)[number]['value']

/** Slower than the run list: the query covers up to 30 days, and one run barely changes it. */
const STATS_POLL_INTERVAL_MS = 60_000

/** A check's response times over a period, and its passed and failed runs as bars, oldest first. */
export function checkStatsQueryOptions(checkId: string, period: StatsPeriod) {
  return queryOptions({
    queryKey: [...CHECKS_QUERY_KEY, checkId, 'stats', period],
    queryFn: () =>
      getDataOrThrow(
        apiClient.api.checks[':id'].stats.$get({ param: { id: checkId }, query: { period } }),
      ),
    refetchInterval: STATS_POLL_INTERVAL_MS,
  })
}
