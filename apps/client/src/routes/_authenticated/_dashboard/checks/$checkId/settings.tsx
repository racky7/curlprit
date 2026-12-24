import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'

import { checkQueryOptions } from '@/queries/checks'

import CheckForm from '../-components/check-form'
import DangerZone from '../-components/danger-zone'

export const Route = createFileRoute('/_authenticated/_dashboard/checks/$checkId/settings')({
  component: CheckSettingsPage,
})

function CheckSettingsPage() {
  const { checkId } = Route.useParams()
  const { data: check } = useSuspenseQuery(checkQueryOptions(checkId))
  // The layout shows "not found" when the check is gone.
  if (!check) return null

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <CheckForm check={check} />
      <DangerZone check={check} />
    </div>
  )
}
