import { authClient, type Session } from '@/lib/auth-client'
import { queryClient } from '@/lib/query'

export const SESSION_QUERY_KEY = ['session'] as const

const SESSION_STALE_TIME_MS = 60_000

/** The signed-in session, or null. Route guards call this before rendering. */
export function getSessionFromQueryClient() {
  return queryClient.fetchQuery({
    queryKey: SESSION_QUERY_KEY,
    queryFn: fetchSession,
    staleTime: SESSION_STALE_TIME_MS,
  })
}

export async function fetchSession(): Promise<Session | null> {
  const { data, error } = await authClient.getSession()
  if (error) throw new Error(error.message ?? "Couldn't load the session")
  return data
}

/** Drops every cached query: after signing in or out, none of it belongs to the new state. */
export function clearSessionQueries() {
  queryClient.clear()
}

export async function signOutSession() {
  const { error } = await authClient.signOut()
  if (error) throw new Error(error.message ?? "Couldn't sign out")
  clearSessionQueries()
}
