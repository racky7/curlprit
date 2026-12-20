import { createFileRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'

export const Route = createFileRoute('/_authenticated/settings/')({
  staticData: { crumb: 'Settings' },
  component: SettingsPage,
})

function SettingsPage() {
  return <PageHeader title="Settings" />
}
