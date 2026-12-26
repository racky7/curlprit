import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { Suspense } from 'react'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatElapsed, formatTime } from '@/lib/check-format'
import { incidentQueryOptions, type Incident } from '@/queries/incidents'

import LoadError from '../-components/load-error'
import RunHistory from '../-components/run-history'
import IncidentStatus from './-components/incident-status'

export const Route = createFileRoute('/_authenticated/incidents/$incidentId')({
  staticData: { crumb: 'Incident' },
  // The open run is in the URL, so a reload or a shared link keeps it.
  validateSearch: (search: Record<string, unknown>): { run?: string } => ({
    run: typeof search.run === 'string' ? search.run : undefined,
  }),
  loader: async ({ context, params }) => {
    const incident = await context.queryClient.fetchQuery(incidentQueryOptions(params.incidentId))
    if (!incident) throw notFound()
    return { crumb: incident.check.name }
  },
  component: IncidentPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
  notFoundComponent: IncidentNotFound,
})

function IncidentPage() {
  const { incidentId } = Route.useParams()
  const { run } = Route.useSearch()
  const { data: incident, dataUpdatedAt } = useSuspenseQuery(incidentQueryOptions(incidentId))
  // It can also disappear later, when a refetch finds its check was deleted.
  if (!incident) throw notFound()
  const { check, checkId, startedAt, recoveredAt, resolvedAt } = incident

  return (
    <div className="wrap-anywhere">
      <PageHeader
        title={check.name}
        description={
          <span className="font-mono">
            {check.method} {check.url}
          </span>
        }
        actions={
          <>
            <IncidentStatus incident={incident} />
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link to="/checks/$checkId" params={{ checkId }} />}
            >
              View check
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-8">
        <Card className="gap-4 p-6">
          <h2>
            {resolvedAt ? 'Lasted' : 'Failing for'}{' '}
            {formatElapsed(startedAt, recoveredAt ?? resolvedAt ?? dataUpdatedAt)}
          </h2>
          <Timeline incident={incident} />
        </Card>
        <section className="flex flex-col gap-4">
          <h2>Runs</h2>
          {/* Resolving changes the period, which loads the runs again: only this part should wait. */}
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <RunHistory
              checkId={checkId}
              period={{ from: startedAt, before: resolvedAt ?? undefined }}
              openRunId={run}
            />
          </Suspense>
        </section>
      </div>
    </div>
  )
}

function Timeline({ incident }: { incident: Incident }) {
  const { startedAt, openedAt, recoveredAt, resolvedAt, resolvedReason, notifications } = incident
  const events = [
    { label: 'First failure', time: startedAt },
    { label: 'Incident opened', time: openedAt },
    { label: 'First passing run', time: recoveredAt },
    {
      label:
        resolvedReason === 'check_paused'
          ? 'Closed because the check was paused'
          : 'Incident resolved',
      time: resolvedAt,
    },
    ...notifications
      .filter(({ status }) => status !== 'pending')
      .map(({ type, createdAt, sentAt, error }) => {
        const name = type === 'opened' ? 'Slack alert' : 'Slack recovery message'
        return {
          label: error ? `${name} failed: ${error}` : `${name} sent`,
          time: sentAt ?? createdAt,
        }
      }),
  ]
    .flatMap(({ label, time }) => (time ? [{ label, time }] : []))
    // A message can be sent late, after the check has already recovered.
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))

  return (
    <ol className="flex flex-col gap-2">
      {events.map(({ label, time }) => (
        <li key={label} className="flex flex-wrap justify-between gap-x-4">
          {label}
          <time dateTime={time} className="text-muted-foreground tabular-nums">
            {formatTime(time)}
          </time>
        </li>
      ))}
    </ol>
  )
}

function IncidentNotFound() {
  return (
    <>
      <PageHeader title="Incident not found" description="Its check may have been deleted." />
      <Button render={<Link to="/incidents" />} nativeButton={false} variant="outline">
        Back to incidents
      </Button>
    </>
  )
}
