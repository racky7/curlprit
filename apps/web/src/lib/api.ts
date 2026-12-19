import { createAuthClient } from 'better-auth/react'
import { hc } from 'hono/client'

import type { AppType } from '@curlprit/server/app'

/** Typed API client: request and response types come from the server's routes. */
export const api = hc<AppType>('/')

/** Better Auth client; the Vite dev server proxies /api to the server. */
export const authClient = createAuthClient()
