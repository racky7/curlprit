import { createFileRoute } from '@tanstack/react-router'

import { Card } from '@/components/ui/card'

export const Route = createFileRoute('/_authenticated/settings/integrations')({
  component: IntegrationsSettingsPage,
})

function IntegrationsSettingsPage() {
  return (
    <Card className="gap-1 p-6">
      <h2>Integrations</h2>
      <p className="text-muted-foreground">Connected services will show up here.</p>
    </Card>
  )
}
