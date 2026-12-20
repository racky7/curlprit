import { createFileRoute } from '@tanstack/react-router'

import NotFound from '../-components/not-found'

/** Catch-all inside the shell, so unknown paths keep the sidebar. */
export const Route = createFileRoute('/_authenticated/$')({
  staticData: { crumb: 'Not found' },
  component: NotFound,
})
