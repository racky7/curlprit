import { createFileRoute, Link } from '@tanstack/react-router'
import { Activity, Plus } from 'lucide-react'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export const Route = createFileRoute('/_authenticated/_dashboard/')({
  component: DashboardPage,
})

function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Every check, its status, uptime and latency."
        actions={
          <Button asChild>
            <Link to="/checks/new">
              <Plus aria-hidden />
              New check
            </Link>
          </Button>
        }
      />
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <Activity className="text-muted-foreground size-6" aria-hidden />
          <h2>No checks yet</h2>
          <p className="text-muted-foreground max-w-sm">
            Checks you create will show up here with their status, uptime, p95 latency and recent
            runs.
          </p>
        </CardContent>
      </Card>
    </>
  )
}
