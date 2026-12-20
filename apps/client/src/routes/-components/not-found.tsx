import { Link } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" description="There's nothing at this address." />
      <Button render={<Link to="/" />} nativeButton={false} variant="outline">
        Back to dashboard
      </Button>
    </>
  )
}
