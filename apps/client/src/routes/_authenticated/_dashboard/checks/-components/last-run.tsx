import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDuration, formatTime } from '@/lib/check-format'
import { runsQueryOptions } from '@/queries/runs'

import NoRuns from '../../../-components/no-runs'
import RunStatus from '../../../-components/run-status'

/** How the check last did, until the overview has a chart. */
export default function LastRun({ checkId }: { checkId: string }) {
  const { data } = useSuspenseInfiniteQuery(runsQueryOptions(checkId))
  const runs = data.pages.flatMap((page) => page.runs)
  if (runs.length === 0) return <NoRuns />

  const lastRun = runs.find(({ status }) => status !== 'pending' && status !== 'running')

  return (
    <Card className="gap-4 p-6">
      <div className="flex items-center justify-between gap-4">
        <h2>Last run</h2>
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={
            <Link to="/checks/$checkId/history" params={{ checkId }}>
              View history
            </Link>
          }
        />
      </div>
      {lastRun ? (
        <div className="flex flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <RunStatus status={lastRun.status} />
            {lastRun.durationMs !== null && (
              <span className="font-mono">{formatDuration(lastRun.durationMs)}</span>
            )}
            <span className="text-muted-foreground">{formatTime(lastRun.scheduledAt)}</span>
          </div>
          {lastRun.errorMessage && <p>{lastRun.errorMessage}</p>}
        </div>
      ) : (
        <p className="text-muted-foreground">The first run hasn't finished yet.</p>
      )}
    </Card>
  )
}
