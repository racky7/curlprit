import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatElapsed, formatTime } from '@/lib/check-format'
import { incidentsQueryOptions } from '@/queries/incidents'

import LoadError from '../-components/load-error'
import IncidentStatus from './-components/incident-status'

export const Route = createFileRoute('/_authenticated/incidents/')({
  loader: async ({ context }) => {
    await context.queryClient.ensureInfiniteQueryData(incidentsQueryOptions())
  },
  component: IncidentsPage,
  pendingComponent: () => (
    <>
      <IncidentsHeader />
      <Skeleton className="h-64 w-full" />
    </>
  ),
  errorComponent: LoadError,
})

function IncidentsPage() {
  const {
    data,
    // Changes with every poll, which keeps the durations of open incidents moving.
    dataUpdatedAt,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(incidentsQueryOptions())
  const incidents = data.pages.flatMap((page) => page.incidents)

  return (
    <>
      <IncidentsHeader />
      <div className="flex flex-col items-center gap-4">
        {incidents.length === 0 ? (
          <NoIncidents />
        ) : (
          <Card className="w-full py-0">
            <Table className="min-w-2xl table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4.5">Check</TableHead>
                  <TableHead className="w-40">Status</TableHead>
                  <TableHead className="w-28 text-right">Duration</TableHead>
                  <TableHead className="w-56 px-4.5 text-right">Started</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {incidents.map((incident) => (
                  <TableRow key={incident.id}>
                    <TableCell className="px-4.5 py-3">
                      <Link
                        to="/incidents/$incidentId"
                        params={{ incidentId: incident.id }}
                        title={incident.checkName}
                        className="focus-visible:ring-ring/50 block truncate rounded-sm font-medium outline-none hover:underline focus-visible:ring-3"
                      >
                        {incident.checkName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <IncidentStatus incident={incident} />
                    </TableCell>
                    <TableCell className="text-right">
                      {formatElapsed(
                        incident.startedAt,
                        incident.recoveredAt ?? incident.resolvedAt ?? dataUpdatedAt,
                      )}
                    </TableCell>
                    <TableCell className="px-4.5 text-right">
                      {formatTime(incident.startedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        )}

        {isFetchNextPageError && (
          <p role="alert" className="text-bad">
            Couldn't load older incidents.
          </p>
        )}
        {hasNextPage && (
          <Button
            variant="outline"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
          >
            {isFetchingNextPage ? 'Loading…' : 'Load older incidents'}
          </Button>
        )}
      </div>
    </>
  )
}

function IncidentsHeader() {
  return <PageHeader title="Incidents" description="Every time a check kept failing." />
}

function NoIncidents() {
  return (
    <Card className="w-full">
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <ShieldCheck className="text-muted-foreground size-6" aria-hidden />
        <h2>No incidents</h2>
        <p className="text-muted-foreground max-w-sm">
          One opens when 2 of a check's last 3 runs fail.
        </p>
      </CardContent>
    </Card>
  )
}
