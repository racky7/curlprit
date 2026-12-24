import { CircleCheck, CircleX } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { formatDuration } from '@/lib/check-format'

/** Illustrative data, not from the API. Show only what the run history can really show. */
const runs = [
  { time: '14:35', passed: true, code: 200, ms: 415 },
  { time: '14:34', passed: true, code: 200, ms: 401 },
  { time: '14:33', passed: false, code: 503, ms: 1_284 },
  { time: '14:32', passed: true, code: 200, ms: 428 },
  { time: '14:31', passed: true, code: 200, ms: 394 },
]

/** A picture of a check's run history. Screen readers get one description instead of the rows. */
export default function ProductPreview() {
  return (
    <div
      role="img"
      aria-label="Example check: its latest runs, each with a result, status code, response time and time"
      className="bg-card rounded-lg border shadow-sm select-none"
    >
      <div className="flex items-start justify-between gap-4 px-5 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-base font-medium">Get product catalog</span>
          <code className="text-muted-foreground truncate">
            GET https://api.example.com/products
          </code>
        </div>
        <span className="text-muted-foreground shrink-0">Every minute</span>
      </div>

      {runs.map(({ time, passed, code, ms }) => (
        <div key={time} className="flex items-center gap-4 border-t px-5 py-3 tabular-nums">
          <span className="flex-1">
            <Badge className={passed ? 'bg-ok-bg text-ok' : 'bg-bad-bg text-bad'}>
              {passed ? <CircleCheck /> : <CircleX />}
              {passed ? 'Passed' : 'Failed'}
            </Badge>
          </span>
          <span className="font-mono">{code}</span>
          <span className="w-20 text-right font-mono">{formatDuration(ms)}</span>
          <span className="text-muted-foreground w-14 text-right">{time}</span>
        </div>
      ))}
    </div>
  )
}
