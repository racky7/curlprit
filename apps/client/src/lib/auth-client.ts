import { createAuthClient } from 'better-auth/react'

/** Better Auth client; the Vite dev server proxies /api to the server. */
export const authClient = createAuthClient()

export type Session = typeof authClient.$Infer.Session

export async function signInWithEmail(credentials: { email: string; password: string }) {
  const { error } = await authClient.signIn.email(credentials)
  if (error) throw new Error(error.message ?? "Couldn't sign in. Try again.")
}
