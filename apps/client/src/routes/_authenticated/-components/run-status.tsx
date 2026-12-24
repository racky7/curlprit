import { CircleCheck, CircleDashed, CircleX, LoaderCircle, TriangleAlert } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import type { RunSummary } from '@/queries/runs'

const STATUSES = {
  pending: { label: 'Waiting', icon: CircleDashed, className: 'bg-off-bg text-off' },
  running: { label: 'Running', icon: LoaderCircle, className: 'bg-info-bg text-info' },
  passed: { label: 'Passed', icon: CircleCheck, className: 'bg-ok-bg text-ok' },
  failed: { label: 'Failed', icon: CircleX, className: 'bg-bad-bg text-bad' },
  // Curlprit's fault, so it must not look like the API failed.
  error: { label: 'Error', icon: TriangleAlert, className: 'bg-warn-bg text-warn' },
}

export default function RunStatus({ status }: { status: RunSummary['status'] }) {
  const { label, icon: Icon, className } = STATUSES[status]
  return (
    <Badge className={className}>
      <Icon aria-hidden />
      {label}
    </Badge>
  )
}
