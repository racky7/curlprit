import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { Activity, Plus } from 'lucide-react'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { checksQueryOptions } from '@/queries/checks'

import LoadError from '../-components/load-error'
import ChecksTable from './-components/checks-table'

export const Route = createFileRoute('/_authenticated/_dashboard/')({
  loader: async ({ context }) => {
    await context.queryClient.fetchQuery(checksQueryOptions())
  },
  component: DashboardPage,
  pendingComponent: DashboardPending,
  errorComponent: LoadError,
})

function DashboardPage() {
  // The update time changes with every poll, which keeps "7 minutes ago" moving.
  const { data: checks, dataUpdatedAt } = useSuspenseQuery(checksQueryOptions())

  return (
    <>
      <DashboardHeader />
      {checks.length > 0 ? <ChecksTable checks={checks} now={dataUpdatedAt} /> : <NoChecks />}
    </>
  )
}

function DashboardPending() {
  return (
    <>
      <DashboardHeader />
      <Skeleton className="h-64 w-full" />
    </>
  )
}

function DashboardHeader() {
  return (
    <PageHeader
      title="Dashboard"
      description="Every request Curlprit monitors for you."
      actions={
        <Button render={<Link to="/checks/new" />} nativeButton={false}>
          <Plus aria-hidden />
          Create new check
        </Button>
      }
    />
  )
}

function NoChecks() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <Activity className="text-muted-foreground size-6" aria-hidden />
        <h2>No checks yet</h2>
        <p className="text-muted-foreground max-w-sm">Checks you create will show up here.</p>
      </CardContent>
    </Card>
  )
}
