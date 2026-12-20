import { createFileRoute, redirect } from '@tanstack/react-router'

import Logo from '@/components/logo'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { returnPath } from '@/lib/return-path'
import { getSessionFromQueryClient } from '@/queries/session'

import SignInForm from './-components/sign-in-form'

type SignInSearch = { redirect?: string }

export const Route = createFileRoute('/sign-in/')({
  validateSearch: (search: Record<string, unknown>): SignInSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: async ({ search }) => {
    const session = await getSessionFromQueryClient()
    if (session) throw redirect({ href: returnPath(search.redirect), replace: true })
  },
  component: SignInPage,
})

function SignInPage() {
  const { redirect } = Route.useSearch()

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 px-6">
      <Logo size="lg" />
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Owner sign-in</CardTitle>
        </CardHeader>
        <CardContent>
          <SignInForm redirectTo={returnPath(redirect)} />
        </CardContent>
      </Card>
    </div>
  )
}
