import { hc } from 'hono/client'

import type { AppType } from '@curlprit/server/app'

/** Typed API client: request and response types come from the server's routes. */
export const apiClient = hc<AppType>('/')

/** A failed API answer: its HTTP status, and a message that can be shown to the user. */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

type ApiResponse = { ok: boolean; status: number; json: () => Promise<unknown> }

/** The body type of a route's successful answers. */
type SuccessData<R extends ApiResponse> = R extends { ok: false }
  ? never
  : Awaited<ReturnType<R['json']>>

/**
 * Unwraps an `apiClient` call: returns the JSON body on success (`undefined` for a 204), and
 * throws an `ApiError` otherwise. Use this instead of checking the status and calling `json()`.
 */
export async function getDataOrThrow<R extends ApiResponse>(
  request: Promise<R>,
): Promise<SuccessData<R>> {
  const response = await request.catch(() => {
    throw new Error("Couldn't reach the server.")
  })
  if (!response.ok) throw new ApiError(await readApiError(response), response.status)
  if (response.status === 204) return undefined as SuccessData<R>
  return (await response.json()) as SuccessData<R>
}

/** The first field issue if there is one, else the server's `error`. */
async function readApiError(response: ApiResponse): Promise<string> {
  if (response.status === 401) return 'Your session has expired. Sign in again.'
  const body = (await response.json().catch(() => null)) as {
    error?: string
    issues?: { message: string }[]
  } | null
  return body?.issues?.[0]?.message ?? body?.error ?? 'Something went wrong'
}
