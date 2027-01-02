import { queryOptions } from '@tanstack/react-query'

import { apiClient, getDataOrThrow } from '@/lib/api'

import { CHECKS_QUERY_KEY } from './checks'

export const UPTIME_PERIODS = [
  { value: '24h', label: '24h', startLabel: '24 hours ago' },
  { value: '7d', label: '7d', startLabel: '7 days ago' },
  { value: '30d', label: '30d', startLabel: '30 days ago' },
] as const

export type UptimePeriod = (typeof UPTIME_PERIODS)[number]['value']

/** Slower than the run list: the query covers up to 30 days, and one run barely changes it. */
const UPTIME_POLL_INTERVAL_MS = 60_000

/** A check's passed and failed runs over a period, as bars, oldest first. */
export function uptimeQueryOptions(checkId: string, period: UptimePeriod) {
  return queryOptions({
    queryKey: [...CHECKS_QUERY_KEY, checkId, 'uptime', period],
    queryFn: async () => {
      const { bars } = await getDataOrThrow(
        apiClient.api.checks[':id'].uptime.$get({ param: { id: checkId }, query: { period } }),
      )
      return bars
    },
    refetchInterval: UPTIME_POLL_INTERVAL_MS,
  })
}
