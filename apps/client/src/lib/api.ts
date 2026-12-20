import { hc } from 'hono/client'

import type { AppType } from '@curlprit/server/app'

/** Typed API client: request and response types come from the server's routes. */
export const apiClient = hc<AppType>('/')
