import { createFileRoute } from '@tanstack/react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { runsQueryOptions } from '@/queries/runs'

import LastRun from '../-components/last-run'
import LoadError from '../../../-components/load-error'

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId/')({
  loader: async ({ context, params }) => {
    await context.queryClient.ensureInfiniteQueryData(runsQueryOptions(params.checkId))
  },
  component: CheckOverviewPage,
  pendingComponent: () => <Skeleton className="h-40 w-full" />,
  errorComponent: LoadError,
})

function CheckOverviewPage() {
  const { checkId } = Route.useParams()
  return <LastRun checkId={checkId} />
}
