import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound, Outlet, useMatchRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { checkQueryOptions } from '@/queries/checks'

import CheckStatus from '../-components/check-status'
import LoadError from '../../-components/load-error'

const tabs = [
  { to: '/checks/$checkId', label: 'Overview' },
  { to: '/checks/$checkId/history', label: 'History' },
  { to: '/checks/$checkId/settings', label: 'Settings' },
] as const

/** What every page of a check shares: the check itself, the tabs and the header. */
export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId')({
  staticData: { crumb: 'Check' },
  loader: async ({ context, params }) => {
    const check = await context.queryClient.fetchQuery(checkQueryOptions(params.checkId))
    if (!check) throw notFound()
    return { crumb: check.name }
  },
  component: CheckLayout,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
  notFoundComponent: CheckNotFound,
})

function CheckLayout() {
  const { checkId } = Route.useParams()
  const matchRoute = useMatchRoute()
  const { data: check } = useSuspenseQuery(checkQueryOptions(checkId))
  // It can also disappear later, when a refetch finds it was deleted.
  if (!check) throw notFound()

  return (
    <div className="wrap-anywhere">
      {/* Joined to the breadcrumb bar: as wide as the shell, with the same left edge. */}
      <div className="border-sidebar-border -mt-8 mb-8 mx-[calc(50%-50cqw)] border-b px-4 pt-1">
        <Tabs value={tabs.find(({ to }) => matchRoute({ to, params: { checkId } }))?.to ?? null}>
          <TabsList variant="line" aria-label="Check pages" className="-ml-2">
            {tabs.map(({ to, label }) => (
              <TabsTrigger
                key={to}
                value={to}
                nativeButton={false}
                render={
                  <Link
                    to={to}
                    params={{ checkId }}
                    activeOptions={{ exact: true, includeSearch: false }}
                  />
                }
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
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
      <Outlet />
    </div>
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
