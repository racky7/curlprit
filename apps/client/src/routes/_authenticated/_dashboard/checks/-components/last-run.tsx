import { useSuspenseInfiniteQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'

import { formatDuration, formatTime, formatTimeAgo } from '@/lib/check-format'
import { runsQueryOptions } from '@/queries/runs'

import RunStatus from '../../../-components/run-status'

/** How the check last did, in one line that opens the run. */
export default function LastRun({ checkId }: { checkId: string }) {
  // The update time changes with every poll, which keeps "7 minutes ago" moving.
  const { data, dataUpdatedAt } = useSuspenseInfiniteQuery(runsQueryOptions(checkId))
  const lastRun = data.pages
    .flatMap((page) => page.runs)
    .find(({ status }) => status !== 'pending' && status !== 'running')
  if (!lastRun) return <p className="text-muted-foreground">No finished runs yet.</p>

  return (
    <div className="flex flex-col items-start gap-1">
      <Link
        to="/checks/$checkId/history"
        params={{ checkId }}
        search={{ run: lastRun.id }}
        className="group flex flex-wrap items-center gap-x-3 gap-y-1"
      >
        <span className="text-muted-foreground">Last run</span>
        <RunStatus status={lastRun.status} />
        {lastRun.durationMs !== null && (
          <span className="font-mono">{formatDuration(lastRun.durationMs)}</span>
        )}
        <time
          dateTime={lastRun.scheduledAt}
          title={formatTime(lastRun.scheduledAt)}
          className="text-muted-foreground group-hover:underline"
        >
          {formatTimeAgo(lastRun.scheduledAt, dataUpdatedAt)}
        </time>
      </Link>
      {lastRun.errorMessage && <p>{lastRun.errorMessage}</p>}
    </div>
  )
}
