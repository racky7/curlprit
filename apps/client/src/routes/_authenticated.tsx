import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'

import AppShell from '@/components/app-shell'
import { getSessionFromQueryClient } from '@/queries/session'

/** Signed-in pages. Signed-out visitors go to /sign-in, which brings them back afterwards. */
export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ location }) => {
    const session = await getSessionFromQueryClient()
    if (!session) {
      throw redirect({ to: '/sign-in', search: { redirect: location.href }, replace: true })
    }
    return { session }
  },
  component: AuthenticatedLayout,
})

function AuthenticatedLayout() {
  const { session } = Route.useRouteContext()

  return (
    <AppShell user={session.user}>
      <Outlet />
    </AppShell>
  )
}
