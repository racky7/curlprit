import { createFileRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'

export const Route = createFileRoute('/_authenticated/_dashboard/checks/new')({
  staticData: { crumb: 'New check' },
  component: NewCheckPage,
})

function NewCheckPage() {
  return <PageHeader title="New check" description="Set up a request for Curlprit to monitor." />
}
