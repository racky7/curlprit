import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDuration, formatTime } from '@/lib/check-format'
import { runsQueryOptions, type RunPeriod } from '@/queries/runs'

import NoRuns from './no-runs'
import RunDetails from './run-details'
import RunStatus from './run-status'

/**
 * A check's runs, newest first, optionally only those in a period. The open run is the page's `run`
 * search param.
 */
export default function RunHistory({
  checkId,
  period,
  openRunId,
}: {
  checkId: string
  period?: RunPeriod
  openRunId?: string
}) {
  const { data, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } =
    useSuspenseInfiniteQuery(runsQueryOptions(checkId, period))
  const navigate = useNavigate()
  const runs = data.pages.flatMap((page) => page.runs)

  const linkTo = (run?: string) =>
    ({
      to: '.',
      search: (previous: object) => ({ ...previous, run }),
      // Keeps the place in the list.
      resetScroll: false,
    }) as const

  return (
    <div className="flex flex-col items-center gap-4">
      {runs.length === 0 ? (
        <NoRuns />
      ) : (
        <Card className="w-full py-0">
          <Table className="min-w-xl table-fixed">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4.5">Status</TableHead>
                <TableHead className="w-20">Code</TableHead>
                <TableHead className="w-32 text-right">Response time</TableHead>
                <TableHead className="w-56 px-4.5 text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((run) => (
                <TableRow
                  key={run.id}
                  data-state={run.id === openRunId ? 'selected' : undefined}
                  className="cursor-pointer"
                  onClick={() => void navigate(linkTo(run.id))}
                >
                  <TableCell className="px-4.5 py-3 whitespace-normal">
                    <div className="flex flex-col gap-1">
                      <RunStatus status={run.status} />
                      {run.errorMessage && (
                        <span className="text-muted-foreground text-xs">{run.errorMessage}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono">{run.responseStatus ?? '–'}</TableCell>
                  <TableCell className="text-right font-mono">
                    {run.durationMs === null ? '–' : formatDuration(run.durationMs)}
                  </TableCell>
                  <TableCell className="px-4.5 text-right">
                    {/* The row is clickable too, but only a link works with the keyboard. */}
                    <Link
                      {...linkTo(run.id)}
                      onClick={(event) => event.stopPropagation()}
                      className="focus-visible:ring-ring/50 rounded-sm outline-none hover:underline focus-visible:ring-3"
                    >
                      {formatTime(run.scheduledAt)}
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {isFetchNextPageError && (
        <p role="alert" className="text-bad">
          Couldn't load older runs.
        </p>
      )}
      {hasNextPage && (
        <Button
          variant="outline"
          disabled={isFetchingNextPage}
          onClick={() => void fetchNextPage()}
        >
          {isFetchingNextPage ? 'Loading…' : 'Load older runs'}
        </Button>
      )}

      {/* Not modal, so another run can be opened from the list without closing this one. */}
      <Sheet
        modal={false}
        disablePointerDismissal
        open={Boolean(openRunId)}
        onOpenChange={(open) => {
          if (!open) void navigate(linkTo())
        }}
      >
        <SheetContent
          showOverlay={false}
          className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          {openRunId && <RunDetails checkId={checkId} runId={openRunId} />}
        </SheetContent>
      </Sheet>
    </div>
  )
}
