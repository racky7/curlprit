import { createFileRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'

import CheckForm from './-components/check-form'

export const Route = createFileRoute('/_authenticated/_dashboard/checks/new')({
  staticData: { crumb: 'Create new check' },
  component: NewCheckPage,
})

function NewCheckPage() {
  return (
    <>
      <PageHeader
        title="Create new check"
        description="Choose a request to send on a schedule, and what a healthy response looks like."
      />
      <CheckForm />
    </>
  )
}
