import { History } from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'

export default function NoRuns() {
  return (
    <Card className="w-full">
      <CardContent className="flex flex-col items-center gap-2 py-6 text-center">
        <History className="text-muted-foreground size-6" aria-hidden />
        <h2>No runs yet</h2>
        <p className="text-muted-foreground">Results and response times will show up here.</p>
      </CardContent>
    </Card>
  )
}
