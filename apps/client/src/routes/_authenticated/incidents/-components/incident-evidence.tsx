import { Link } from '@tanstack/react-router'
import { ArrowRight, Minus, Plus } from 'lucide-react'
import type { ReactNode } from 'react'

import { Card } from '@/components/ui/card'
import { describeAssertion, formatDuration, formatTime } from '@/lib/check-format'
import type { Incident } from '@/queries/incidents'
import type { Evidence, OtherChecks } from '@curlprit/db/evidence'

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

  return (
    <Card className="gap-4 p-6">
      <h2>Evidence</h2>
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

    case 'fields': {
      const { isJson, removed, added, retyped, omittedCount } = evidence
      if (!isJson) return <h3>The response is no longer JSON</h3>
      return (
        <>
          <h3>The response has different fields</h3>
          <Changes omittedCount={omittedCount}>
            {removed.map(({ path, types }) =>
              // The list is still there: only its items are gone.
              path.endsWith('[*]') ? (
                <Change key={path} type="changed">
                  {path.slice(0, -3)} is now empty
                </Change>
              ) : (
                <Change key={path} type="removed">
                  {path} <Muted>({types.join(' or ')})</Muted>
                </Change>
              ),
            )}
            {added.map(({ path, types }) =>
              path.endsWith('[*]') ? (
                <Change key={path} type="changed">
                  {path.slice(0, -3)} is no longer empty
                </Change>
              ) : (
                <Change key={path} type="added">
                  {path} <Muted>({types.join(' or ')})</Muted>
                </Change>
              ),
            )}
            {retyped.map(({ path, before, after }) => (
              <Change key={path} type="changed">
                {path === '$' ? 'The body' : path} was {before.join(' or ')}, now{' '}
                {after.join(' or ')}
              </Change>
            ))}
          </Changes>
        </>
      )
    }

    case 'headers': {
      const { removed, added, changed, omittedCount } = evidence
      return (
        <>
          <h3>The response has different headers</h3>
          <Changes omittedCount={omittedCount}>
            {removed.map(({ name, value }) => (
              <Change key={name} type="removed">
                {name}: <Muted>{value}</Muted>
              </Change>
            ))}
            {added.map(({ name, value }) => (
              <Change key={name} type="added">
                {name}: <Muted>{value}</Muted>
              </Change>
            ))}
            {changed.map(({ name, before, after }) => (
              <Change key={name} type="changed">
                {name}: <Muted>{before}</Muted> → <Muted>{after}</Muted>
              </Change>
            ))}
          </Changes>
        </>
      )
    }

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
      const { host, sameHost, otherHosts } = evidence
      const passingCount = sameHost.passingCount + otherHosts.passingCount
      const count = sameHost.failingCount || otherHosts.failingCount
      const checks = count === 1 ? '1 other check' : `${count} other checks`
      const verb = count === 1 ? 'is' : 'are'
      return (
        <>
          <h3>
            {sameHost.failingCount > 0
              ? `${checks} on ${host} ${verb} failing too`
              : otherHosts.failingCount > 0
                ? `${checks} on other hosts ${verb} failing too`
                : passingCount > 0
                  ? 'No other check is failing'
                  : "Your other checks hadn't run yet when this incident opened"}
          </h3>
          <OtherChecksGroup label={`On ${host}`} checks={sameHost} />
          <OtherChecksGroup label="On other hosts" checks={otherHosts} />
        </>
      )
    }
  }
}

function OtherChecksGroup({ label, checks }: { label: string; checks: OtherChecks }) {
  const { failing, failingCount, passingCount, notRunCount } = checks
  const counts = [
    failingCount > 0 && `${failingCount} failing`,
    passingCount > 0 && `${passingCount} passing`,
    notRunCount > 0 && `${notRunCount} not run since the incident started`,
  ].filter(Boolean)
  if (counts.length === 0) return null

  return (
    <div className="text-muted-foreground">
      {label}: {counts.join(', ')}
      {failing.length > 0 && (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          {failing.map(({ id, name }) => (
            <li key={id}>
              <Link
                to="/checks/$checkId"
                params={{ checkId: id }}
                className="text-foreground focus-visible:ring-ring/50 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
              >
                {name}
              </Link>
            </li>
          ))}
          {failingCount > failing.length && <li>and {failingCount - failing.length} more</li>}
        </ul>
      )}
    </div>
  )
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

function Changes({ omittedCount, children }: { omittedCount: number; children: ReactNode }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {children}
      {omittedCount > 0 && <li className="text-muted-foreground">and {omittedCount} more</li>}
    </ul>
  )
}

const CHANGE_TYPES = {
  removed: { label: 'Removed', icon: Minus, className: 'text-bad' },
  added: { label: 'Added', icon: Plus, className: 'text-ok' },
  changed: { label: 'Changed', icon: ArrowRight, className: 'text-warn' },
}

function Change({ type, children }: { type: keyof typeof CHANGE_TYPES; children: ReactNode }) {
  const { label, icon: Icon, className } = CHANGE_TYPES[type]
  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
      <span className={`flex items-center gap-1.5 self-start ${className}`}>
        <Icon className="size-4 shrink-0" aria-hidden />
        {label}
      </span>
      <span className="self-center font-mono text-xs">{children}</span>
    </li>
  )
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>
}
