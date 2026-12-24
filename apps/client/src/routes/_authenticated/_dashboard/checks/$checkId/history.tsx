import { createFileRoute } from '@tanstack/react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { runsQueryOptions } from '@/queries/runs'

import LoadError from '../../../-components/load-error'
import RunHistory from '../../../-components/run-history'

/** The open run is in the URL, so a reload or a shared link keeps it. */
type HistorySearch = { run?: string }

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId/history')({
  validateSearch: (search: Record<string, unknown>): HistorySearch => ({
    run: typeof search.run === 'string' ? search.run : undefined,
  }),
  loader: async ({ context, params }) => {
    await context.queryClient.ensureInfiniteQueryData(runsQueryOptions(params.checkId))
  },
  component: CheckHistoryPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
})

function CheckHistoryPage() {
  const { checkId } = Route.useParams()
  const { run } = Route.useSearch()
  return <RunHistory checkId={checkId} openRunId={run} />
}
