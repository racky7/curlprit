import { QueryClient } from '@tanstack/react-query'

/** One client for the app: shared by React (QueryClientProvider) and the router's loaders. */
export const queryClient = new QueryClient()

/** The shortest check interval, so polling more often would rarely find anything new. */
export const POLL_INTERVAL_MS = 10_000
