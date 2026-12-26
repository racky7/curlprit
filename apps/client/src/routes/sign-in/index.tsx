import { createFileRoute, Link, redirect } from '@tanstack/react-router'

import { returnPath } from '@/lib/return-path'
import { getSessionFromQueryClient } from '@/queries/session'

import AuthLayout from '../-components/auth-layout'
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
    <AuthLayout
      title="Sign in"
      description={
        <>
          New here?{' '}
          <Link to="/sign-up" search={{ redirect }} className="text-foreground underline">
            Create an account
          </Link>
        </>
      }
    >
      <SignInForm redirectTo={returnPath(redirect)} />
    </AuthLayout>
  )
}
