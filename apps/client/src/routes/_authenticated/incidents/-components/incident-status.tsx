import { CircleAlert, CircleCheck, CirclePause } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import type { IncidentSummary } from '@/queries/incidents'

const STATUSES = {
  open: { label: 'Open', icon: CircleAlert, className: 'bg-bad-bg text-bad' },
  recovered: { label: 'Recovered', icon: CircleCheck, className: 'bg-ok-bg text-ok' },
  // Not green: nothing shows that the API works again.
  check_paused: { label: 'Check paused', icon: CirclePause, className: 'bg-off-bg text-off' },
}

type IncidentStatusProps = { incident: Pick<IncidentSummary, 'resolvedReason'> }

export default function IncidentStatus({ incident }: IncidentStatusProps) {
  const { label, icon: Icon, className } = STATUSES[incident.resolvedReason ?? 'open']
  return (
    <Badge className={className}>
      <Icon aria-hidden />
      {label}
    </Badge>
  )
}
