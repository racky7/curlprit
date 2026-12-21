import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { History } from 'lucide-react'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { checkQueryOptions } from '@/queries/checks'

import CheckStatus from '../-components/check-status'
import LoadError from '../-components/load-error'
import CheckDetails from './-components/check-details'
import DangerZone from './-components/danger-zone'

/** The open tab is in the URL, so a reload or a shared link keeps it. Overview is the default. */
type CheckSearch = { tab?: 'settings' }

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId')({
  staticData: { crumb: 'Check' },
  validateSearch: (search: Record<string, unknown>): CheckSearch =>
    search.tab === 'settings' ? { tab: 'settings' } : {},
  loader: async ({ context, params }) => {
    const check = await context.queryClient.fetchQuery(checkQueryOptions(params.checkId))
    if (!check) throw notFound()
    return { crumb: check.name }
  },
  component: CheckPage,
  pendingComponent: () => <Skeleton className="h-96 w-full max-w-3xl" />,
  errorComponent: LoadError,
  notFoundComponent: CheckNotFound,
})

function CheckPage() {
  const { checkId } = Route.useParams()
  const { tab = 'overview' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: check } = useSuspenseQuery(checkQueryOptions(checkId))
  // It can also disappear later, when a refetch finds it was deleted.
  if (!check) throw notFound()

  return (
    <div className="max-w-3xl wrap-anywhere">
      <PageHeader
        title={check.name}
        description={
          <span className="font-mono">
            {check.config.method} {check.config.url}
          </span>
        }
        actions={<CheckStatus isActive={check.isActive} />}
      />
      <Tabs
        value={tab}
        onValueChange={(next) =>
          void navigate({ search: next === 'settings' ? { tab: 'settings' } : {}, replace: true })
        }
        className="gap-6"
      >
        <TabsList variant="line">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-6 text-center">
              <History className="text-muted-foreground size-6" aria-hidden />
              <h2>No runs yet</h2>
              <p className="text-muted-foreground">Results and response times will show up here.</p>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="settings" className="flex flex-col gap-6">
          <CheckDetails check={check} />
          <DangerZone check={check} />
        </TabsContent>
      </Tabs>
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
