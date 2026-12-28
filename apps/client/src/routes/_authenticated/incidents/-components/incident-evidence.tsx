import { Link } from '@tanstack/react-router'
import { ArrowRight, Copy, Minus, Plus } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { describeAssertion, formatDuration, formatTime } from '@/lib/check-format'
import { buildIncidentPrompt } from '@/lib/incident-prompt'
import type { Incident } from '@/queries/incidents'
import type { Change, Evidence } from '@curlprit/db/evidence'

/** Collecting takes seconds. After this long it has failed, or the incident is from before evidence. */
const COLLECTING_LIMIT_MS = 2 * 60_000

type IncidentEvidenceProps = {
  incident: Incident
  /** When the incident was loaded. */
  now: number
}

/** What Curlprit found out when the incident opened. */
export default function IncidentEvidence({ incident, now }: IncidentEvidenceProps) {
  const { evidence, openedAt } = incident

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(buildIncidentPrompt(incident))
      toast.add({
        type: 'success',
        title: 'Prompt copied',
        description: 'Paste it into Cursor, Claude or another AI',
      })
    } catch {
      toast.add({ type: 'error', title: "Couldn't copy the prompt" })
    }
  }

  return (
    <Card className="gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2>Evidence</h2>
        {evidence.length > 0 && (
          <Button variant="outline" size="sm" onClick={copyPrompt}>
            <Copy aria-hidden />
            Copy prompt
          </Button>
        )}
      </div>
      {evidence.length > 0 ? (
        <ol className="divide-border flex flex-col divide-y">
          {evidence.map(({ number, content }) => (
            <li key={number} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
              <EvidenceItem evidence={content} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">
          {now - Date.parse(openedAt) < COLLECTING_LIMIT_MS
            ? 'Collecting evidence…'
            : 'No evidence was collected for this incident.'}
        </p>
      )}
    </Card>
  )
}

function EvidenceItem({ evidence }: { evidence: Evidence }) {
  switch (evidence.kind) {
    case 'outcome': {
      const { runId, errorType, errorMessage, status, lastPass } = evidence
      // Another problem, such as a timeout, says more than the status that came before it.
      const title =
        errorType !== 'assertion' || !lastPass
          ? errorMessage
          : lastPass.status === status
            ? `The status is still ${status}`
            : `The status changed from ${lastPass.status} to ${status}`
      return (
        <>
          <h3>{title}</h3>
          <p className="text-muted-foreground">
            <RunLink runId={runId}>View the failed run</RunLink>
            {' · '}
            {lastPass ? (
              <RunLink runId={lastPass.runId}>
                Last passed {formatTime(lastPass.scheduledAt)}
              </RunLink>
            ) : (
              'This check never passed before, so there is nothing to compare with.'
            )}
          </p>
        </>
      )
    }

    case 'check_edit':
      return (
        <>
          <h3>The check was changed after it last passed</h3>
          <p className="text-muted-foreground">
            {formatTime(evidence.editedAt)}. The new settings may be why it fails.
          </p>
        </>
      )

    case 'assertions':
      return (
        <>
          <h3>
            {evidence.failed.length === 1
              ? '1 assertion failed'
              : `${evidence.failed.length} assertions failed`}
          </h3>
          <ul className="flex flex-col gap-2 font-mono text-xs">
            {evidence.failed.map(({ assertion, actual, error, previous }, index) => (
              <li key={index}>
                {describeAssertion(assertion)}
                <div className="text-muted-foreground">
                  {error ?? `Got ${actual}`}
                  {previous !== null && ` · was ${previous} when the check last passed`}
                </div>
              </li>
            ))}
          </ul>
        </>
      )

    case 'fields':
      return (
        <>
          <h3>The response has different fields</h3>
          <Changes changes={evidence.changes} />
        </>
      )

    case 'headers':
      return (
        <>
          <h3>The response has different headers</h3>
          <Changes changes={evidence.changes} />
        </>
      )

    case 'response_time': {
      const { durationMs, p50Ms, p95Ms, passCount, isSlow } = evidence
      return (
        <>
          <h3>
            {isSlow
              ? 'Much slower than usual'
              : durationMs > p95Ms
                ? 'A bit slower than usual'
                : 'The response time is normal'}
            : {formatDuration(durationMs)}
          </h3>
          <p className="text-muted-foreground">
            Of the {passCount.toLocaleString('en')} passing runs in the 24 hours before, half took{' '}
            {formatDuration(p50Ms)} or less, and 95% took {formatDuration(p95Ms)} or less.
          </p>
        </>
      )
    }

    case 'other_checks': {
      const { host, checks } = evidence
      const failing = checks.filter(({ status }) => status === 'failing')
      const passing = checks.filter(({ status }) => status === 'passing')
      const notRun = checks.filter(({ status }) => status === 'not_run')
      const failingOnHost = failing.filter(({ isSameHost }) => isSameHost)
      const counts = [
        failing.length > 0 && `${failing.length} failing`,
        passing.length > 0 && `${passing.length} passing`,
        notRun.length > 0 && `${notRun.length} not run since the incident started`,
      ].filter(Boolean)
      return (
        <>
          <h3>
            {failingOnHost.length > 0
              ? `Other checks on ${host} are failing too`
              : failing.length > 0
                ? 'Checks on other hosts are failing too'
                : passing.length > 0
                  ? 'No other check is failing'
                  : "Your other checks hadn't run yet when this incident opened"}
          </h3>
          <p className="text-muted-foreground">Your other checks: {counts.join(', ')}</p>
          {failing.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {failing.map(({ id, name }) => (
                <li key={id}>
                  <Link
                    to="/checks/$checkId"
                    params={{ checkId: id }}
                    className="focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )
    }
  }
}

/** Opens a run in the side panel of the page's run history. */
function RunLink({ runId, children }: { runId: string; children: ReactNode }) {
  return (
    <Link
      to="."
      search={(previous: object) => ({ ...previous, run: runId })}
      resetScroll={false}
      className="text-foreground focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
    >
      {children}
    </Link>
  )
}

function Changes({ changes }: { changes: Change[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {changes.map(({ name, before, after }) => {
        const type = before === null ? 'added' : after === null ? 'removed' : 'changed'
        const { label, icon: Icon, className } = CHANGE_TYPES[type]
        return (
          <li key={name} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
            <span className={`flex items-center gap-1.5 self-start ${className}`}>
              <Icon className="size-4 shrink-0" aria-hidden />
              {label}
            </span>
            <span className="self-center font-mono text-xs">
              {name}:{' '}
              <span className="text-muted-foreground">
                {type === 'changed' ? `${before} → ${after}` : (before ?? after)}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const CHANGE_TYPES = {
  removed: { label: 'Removed', icon: Minus, className: 'text-bad' },
  added: { label: 'Added', icon: Plus, className: 'text-ok' },
  changed: { label: 'Changed', icon: ArrowRight, className: 'text-warn' },
}
