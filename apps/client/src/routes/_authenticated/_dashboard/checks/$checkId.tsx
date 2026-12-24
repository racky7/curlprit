import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { checkQueryOptions } from '@/queries/checks'
import { runsQueryOptions } from '@/queries/runs'

import CheckStatus from '../-components/check-status'
import LoadError from '../-components/load-error'
import CheckForm from './-components/check-form'
import DangerZone from './-components/danger-zone'
import LastRun from './-components/last-run'
import RunHistory from './-components/run-history'

/**
 * The open tab and run are in the URL, so a reload or a shared link keeps them. Overview is the
 * default tab, and a run only opens on the history tab.
 */
type CheckSearch = { tab?: 'history' | 'settings'; run?: string }

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId')({
  staticData: { crumb: 'Check' },
  validateSearch: (search: Record<string, unknown>): CheckSearch => {
    if (search.tab === 'settings') return { tab: 'settings' }
    if (search.tab !== 'history') return {}
    return { tab: 'history', run: typeof search.run === 'string' ? search.run : undefined }
  },
  loader: async ({ context, params }) => {
    const check = await context.queryClient.fetchQuery(checkQueryOptions(params.checkId))
    if (!check) throw notFound()
    await context.queryClient.ensureInfiniteQueryData(runsQueryOptions(params.checkId))
    return { crumb: check.name }
  },
  component: CheckPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
  notFoundComponent: CheckNotFound,
})

function CheckPage() {
  const { checkId } = Route.useParams()
  const { tab = 'overview', run } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: check } = useSuspenseQuery(checkQueryOptions(checkId))
  // It can also disappear later, when a refetch finds it was deleted.
  if (!check) throw notFound()

  return (
    <Tabs
      value={tab}
      onValueChange={(next) =>
        void navigate({ search: next === 'overview' ? {} : { tab: next }, replace: true })
      }
      className="gap-0 wrap-anywhere"
    >
      {/* Joined to the breadcrumb bar: as wide as the shell, with the same left edge. */}
      <div className="-mt-8 mb-8 mx-[calc(50%-50cqw)] border-b px-4 pt-1">
        <TabsList variant="line" className="-ml-2">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
      </div>
      <PageHeader
        title={check.name}
        description={
          <span className="font-mono">
            {check.config.method} {check.config.url}
          </span>
        }
        actions={<CheckStatus isActive={check.isActive} />}
      />
      <TabsContent value="overview">
        <LastRun checkId={checkId} />
      </TabsContent>
      <TabsContent value="history">
        <RunHistory checkId={checkId} openRunId={run} />
      </TabsContent>
      <TabsContent value="settings" className="flex max-w-4xl flex-col gap-6">
        <CheckForm check={check} />
        <DangerZone check={check} />
      </TabsContent>
    </Tabs>
  )
}

function CheckNotFound() {
  return (
    <>
      <PageHeader title="Check not found" description="It may have been deleted." />
      <Button render={<Link to="/" />} nativeButton={false} variant="outline">
        Back to dashboard
      </Button>
    </>
  )
}
