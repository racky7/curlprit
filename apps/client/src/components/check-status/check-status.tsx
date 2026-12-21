import { Badge } from '@/components/ui/badge'

/** Whether the check is scheduled. It says nothing about whether its last run passed. */
export default function CheckStatus({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <Badge variant="outline">Active</Badge>
  ) : (
    <Badge className="bg-off-bg text-off">Paused</Badge>
  )
}
