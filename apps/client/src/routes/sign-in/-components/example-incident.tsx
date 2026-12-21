import { cn } from 'cn'
import { CircleCheck, CircleX } from 'lucide-react'

/** Total axis length of the timing chart. Both runs share it, so the bars compare honestly. */
const AXIS_MS = 10_000

type Phase = { name: string; ms: number; className: string }

const connectPhases: Phase[] = [
  { name: 'dns', ms: 12, className: 'bg-timing-dns' },
  { name: 'tcp', ms: 14, className: 'bg-timing-tcp' },
  { name: 'tls', ms: 26, className: 'bg-timing-tls' },
]

const lastGoodRun: Phase[] = [
  ...connectPhases,
  { name: 'ttfb', ms: 180, className: 'bg-timing-ttfb' },
  { name: 'download', ms: 8, className: 'bg-timing-download' },
]

const failingRun: Phase[] = [
  ...connectPhases,
  { name: 'ttfb', ms: 9_948, className: 'bg-timing-ttfb' },
]

const evidence = [
  { id: 'E2', text: 'DNS, TCP and TLS timings unchanged. Only the wait for the first byte grew' },
  { id: 'E3', text: 'payments-gateway v2.14.0 deployed 6 min before the first failure' },
  { id: 'E4', text: 'Get product catalog, on the same host, still passing' },
]

/** A static sample of what an investigation produces. Illustrative data, not from the API. */
export default function ExampleIncident() {
  return (
    <figure className="flex flex-col gap-4">
      <div className="bg-background rounded-lg border">
        <div className="flex items-baseline gap-3 border-b px-5 py-4">
          <span className="text-muted-foreground font-mono text-xs">INC-42</span>
          <span className="text-base font-medium">Payment authorize failing</span>
        </div>

        <div className="flex flex-col gap-4 border-b p-5">
          <div className="flex items-center gap-3">
            <EvidenceId id="E1" />
            <code>POST /payments/authorize</code>
          </div>
          <TimingRow
            label="Last good run"
            status="200"
            total="240 ms"
            phases={lastGoodRun}
            passed
          />
          <TimingRow label="First failure" status="502" total="10,000 ms" phases={failingRun} />
          <div className="text-muted-foreground flex items-center gap-2 text-xs">
            <span className="bg-timing-ttfb size-2 rounded-[2px]" aria-hidden />
            Waiting for the first byte
          </div>
        </div>

        <ul className="flex flex-col gap-3 border-b p-5">
          {evidence.map(({ id, text }) => (
            <li key={id} className="flex items-start gap-3">
              <EvidenceId id={id} />
              <span className="text-foreground-2">{text}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-2 p-5">
          <span className="text-muted-foreground text-xs">Likely cause, high confidence</span>
          <span className="text-base font-medium">
            payments-gateway v2.14.0 introduced a hang in authorization
          </span>
          <span className="text-muted-foreground flex items-center gap-2 text-xs">
            Based on
            <EvidenceId id="E1" />
            <EvidenceId id="E2" />
            <EvidenceId id="E3" />
          </span>
        </div>
      </div>
      <figcaption className="text-muted-foreground text-xs">Example incident</figcaption>
    </figure>
  )
}

function EvidenceId({ id }: { id: string }) {
  return (
    <span className="border-evidence-border bg-evidence text-evidence-foreground shrink-0 rounded-sm border px-1.5 font-mono text-xs font-medium">
      {id}
    </span>
  )
}

type TimingRowProps = {
  label: string
  status: string
  total: string
  phases: Phase[]
  passed?: boolean
}

function TimingRow({ label, status, total, phases, passed = false }: TimingRowProps) {
  const StatusIcon = passed ? CircleCheck : CircleX

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-4">
        <span className="text-foreground-2">{label}</span>
        <span className="flex items-center gap-3 font-mono text-xs tabular-nums">
          <span className={cn('flex items-center gap-1.5', passed ? 'text-ok' : 'text-bad')}>
            <StatusIcon className="size-3.5" aria-hidden />
            {status}
          </span>
          <span className="w-18 text-right">{total}</span>
        </span>
      </div>
      <div className="bg-muted flex h-2 overflow-hidden rounded-[2px]" aria-hidden>
        {phases.map((phase) => (
          <span
            key={phase.name}
            className={phase.className}
            style={{ width: `${(phase.ms / AXIS_MS) * 100}%` }}
          />
        ))}
      </div>
    </div>
  )
}
