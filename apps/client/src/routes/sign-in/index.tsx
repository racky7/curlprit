import { createFileRoute, redirect } from '@tanstack/react-router'

import Logo from '@/components/logo'
import { returnPath } from '@/lib/return-path'
import { getSessionFromQueryClient } from '@/queries/session'

import ProductPreview from './-components/product-preview'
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
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <main className="flex flex-col px-6 py-6 sm:px-8 sm:py-8">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 py-12">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl">Sign in</h1>
            <p className="text-muted-foreground">
              This Curlprit instance has a single Owner account
            </p>
          </div>
          <SignInForm redirectTo={returnPath(redirect)} />
        </div>
      </main>

      <aside className="bg-muted hidden flex-col justify-center border-l px-12 py-8 lg:flex">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h2 className="text-3xl tracking-tight">Know if your API is working</h2>
            <p className="text-foreground-2">
              Curlprit calls your endpoints on a schedule and records every result
            </p>
          </div>
          <ProductPreview />
        </div>
      </aside>
    </div>
  )
}
