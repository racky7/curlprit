import { createFileRoute } from '@tanstack/react-router'

/** Parent of the incident pages, so they sit under "Incidents" in the breadcrumbs. */
export const Route = createFileRoute('/_authenticated/incidents')({
  staticData: { crumb: 'Incidents' },
})
