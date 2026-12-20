import { createFileRoute } from '@tanstack/react-router'

/** Pathless parent so check pages sit under "Dashboard" in the breadcrumbs. */
export const Route = createFileRoute('/_authenticated/_dashboard')({
  staticData: { crumb: 'Dashboard' },
})
