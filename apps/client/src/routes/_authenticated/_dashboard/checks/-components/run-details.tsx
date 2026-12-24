import { useQuery } from '@tanstack/react-query'
import { CircleCheck, CircleX } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { describeAssertion, formatDuration, formatTime } from '@/lib/check-format'
import { runQueryOptions, type Run } from '@/queries/runs'

import RunStatus from './run-status'

/** The content of the side panel for one run. */
export default function RunDetails({ checkId, runId }: { checkId: string; runId: string }) {
  const { data: run, isPending, refetch } = useQuery(runQueryOptions(checkId, runId))

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle>{run ? formatTime(run.scheduledAt) : 'Run'}</SheetTitle>
        <SheetDescription>
          {run === null ? 'This run was not found. It may have been deleted.' : 'Run details'}
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-6 px-4 pb-6 wrap-anywhere">
        {isPending && <Skeleton className="h-64 w-full" />}
        {run === undefined && !isPending && (
          <div role="alert" className="flex flex-col items-start gap-3">
            Couldn't load this run.
            <Button variant="outline" onClick={() => void refetch()}>
              Try again
            </Button>
          </div>
        )}
        {run && <RunResult run={run} />}
      </div>
    </>
  )
}

function RunResult({ run }: { run: Run }) {
  const headers = Object.entries(run.responseHeaders ?? {})

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <RunStatus status={run.status} />
        {run.errorMessage && <p>{run.errorMessage}</p>}
      </div>

      <dl className="grid grid-cols-[8rem_minmax(0,1fr)] gap-y-2">
        <dt className="text-muted-foreground">Response time</dt>
        <dd className="font-mono">
          {run.durationMs === null ? '–' : formatDuration(run.durationMs)}
        </dd>
        <dt className="text-muted-foreground">Status code</dt>
        <dd className="font-mono">{run.responseStatus ?? '–'}</dd>
      </dl>

      {run.assertionResults && run.assertionResults.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3>Assertions</h3>
          <ul className="flex flex-col gap-2">
            {run.assertionResults.map(({ assertion, passed, actual, error }, index) => (
              <li key={index} className="flex gap-2">
                {passed ? (
                  <CircleCheck className="text-ok mt-0.5 size-4 shrink-0" aria-label="Passed" />
                ) : (
                  <CircleX className="text-bad mt-0.5 size-4 shrink-0" aria-label="Failed" />
                )}
                <div className="min-w-0 font-mono">
                  {describeAssertion(assertion)}
                  {!passed && (
                    <div className="text-muted-foreground">{error ?? `Got ${actual}`}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {headers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3>Response headers</h3>
          <dl className="flex flex-col gap-1 font-mono text-xs">
            {headers.map(([name, value]) => (
              <div key={name}>
                <dt className="text-muted-foreground inline">{name}: </dt>
                <dd className="inline">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {run.responseStatus !== null && (
        <section className="flex flex-col gap-2">
          <h3>Response body</h3>
          {run.responseBody ? (
            <>
              <pre className="bg-background max-h-96 overflow-auto rounded-md border p-3 text-xs whitespace-pre-wrap">
                {run.responseBody}
              </pre>
              <p className="text-muted-foreground text-xs">Only the first 16 KB is kept.</p>
            </>
          ) : (
            <p className="text-muted-foreground">
              {run.responseBody === '' ? 'Empty' : 'Only failed runs keep their response body.'}
            </p>
          )}
        </section>
      )}
    </>
  )
}
