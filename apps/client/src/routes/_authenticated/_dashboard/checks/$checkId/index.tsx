import { createFileRoute } from '@tanstack/react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { runsQueryOptions } from '@/queries/runs'
import { UPTIME_PERIODS, uptimeQueryOptions, type UptimePeriod } from '@/queries/uptime'

import LastRun from '../-components/last-run'
import UptimeCard from '../-components/uptime-card'
import LoadError from '../../../-components/load-error'

/** The uptime period is in the URL, so a reload or a shared link keeps it. */
type OverviewSearch = { period?: UptimePeriod }

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId/')({
  validateSearch: (search: Record<string, unknown>): OverviewSearch => ({
    period: UPTIME_PERIODS.find(({ value }) => value === search.period)?.value,
  }),
  loaderDeps: ({ search }) => ({ period: search.period ?? '24h' }),
  loader: async ({ context, params, deps }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(uptimeQueryOptions(params.checkId, deps.period)),
      context.queryClient.ensureInfiniteQueryData(runsQueryOptions(params.checkId)),
    ])
  },
  component: CheckOverviewPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
})

function CheckOverviewPage() {
  const { checkId } = Route.useParams()
  const { period = '24h' } = Route.useSearch()
  return (
    <div className="flex flex-col gap-6">
      <UptimeCard checkId={checkId} period={period} />
      <LastRun checkId={checkId} />
    </div>
  )
}
