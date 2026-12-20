import { QueryClient } from '@tanstack/react-query'

/** One client for the app: shared by React (QueryClientProvider) and the router's loaders. */
export const queryClient = new QueryClient()
