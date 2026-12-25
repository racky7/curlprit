import { createFileRoute, redirect } from '@tanstack/react-router'

/** Settings has no page of its own: open the first tab. */
export const Route = createFileRoute('/_authenticated/settings/')({
  beforeLoad: () => {
    throw redirect({ to: '/settings/account', replace: true })
  },
})
