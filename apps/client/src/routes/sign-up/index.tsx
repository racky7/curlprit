import { createFileRoute, Link, redirect } from '@tanstack/react-router'

import { returnPath } from '@/lib/return-path'
import { getSessionFromQueryClient } from '@/queries/session'

import AuthLayout from '../-components/auth-layout'
import SignUpForm from './-components/sign-up-form'

type SignUpSearch = { redirect?: string }

export const Route = createFileRoute('/sign-up/')({
  validateSearch: (search: Record<string, unknown>): SignUpSearch => ({
    redirect: typeof search.redirect === 'string' ? search.redirect : undefined,
  }),
  beforeLoad: async ({ search }) => {
    const session = await getSessionFromQueryClient()
    if (session) throw redirect({ href: returnPath(search.redirect), replace: true })
  },
  component: SignUpPage,
})

function SignUpPage() {
  const { redirect } = Route.useSearch()

  return (
    <AuthLayout
      title="Create an account"
      description={
        <>
          Already have one?{' '}
          <Link to="/sign-in" search={{ redirect }} className="text-foreground underline">
            Sign in
          </Link>
        </>
      }
    >
      <SignUpForm redirectTo={returnPath(redirect)} />
    </AuthLayout>
  )
}
