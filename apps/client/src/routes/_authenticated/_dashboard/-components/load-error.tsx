import { useRouter, type ErrorComponentProps } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** Shown when a page's loader fails. The messages thrown in `queries/` are written for the user. */
export default function LoadError({ error }: ErrorComponentProps) {
  const router = useRouter()

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="alert" className="flex items-center gap-2">
          <CircleAlert className="text-bad size-4 shrink-0" aria-hidden />
          {error instanceof Error ? error.message : "Couldn't load this page."}
        </p>
        <Button variant="outline" onClick={() => void router.invalidate()}>
          Try again
        </Button>
      </CardContent>
    </Card>
  )
}
