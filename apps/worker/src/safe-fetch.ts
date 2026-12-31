// `fetch`, but it never calls a private address: see adr/0009.
import { lookup } from 'node:dns/promises'

import type { RunErrorType } from '@curlprit/db/checks'

import { isPublicAddress } from './public-address'

const MAX_REDIRECTS = 20

export type RequestOptions = {
  /** For local development. Anyone can create checks, so elsewhere they could read internal services. */
  allowPrivateAddresses?: boolean
}

type FetchRequest = { method: string; headers: Headers; body?: string; signal: AbortSignal }

/** A request that we stopped ourselves. The message is shown to the user. */
export class RequestError extends Error {
  constructor(
    readonly type: Extract<RunErrorType, 'blocked' | 'invalid_response'>,
    message: string,
  ) {
    super(message)
  }
}

/** Follows redirects itself, as `fetch` would follow one to a private address. */
export async function safeFetch(
  startUrl: string,
  request: FetchRequest,
  options: RequestOptions,
): Promise<Response> {
  const { headers, signal } = request
  let { method, body } = request
  let url = new URL(startUrl)

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const response = await fetchOnce(url, { method, headers, body, signal }, options)
    const location = response.headers.get('location')
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response

    const next = URL.parse(location, url.href)
    // Bun's `fetch` also opens `file:` URLs, which are files on this server.
    if (!next || !['http:', 'https:'].includes(next.protocol)) {
      throw new RequestError('invalid_response', "The redirect couldn't be followed")
    }
    // 307 and 308 repeat the request. The older ones turn a POST into a GET.
    if (response.status === 303 || (response.status < 303 && method === 'POST')) {
      method = 'GET'
      body = undefined
      headers.delete('content-type')
    }
    // Another site must not get the credentials.
    if (next.origin !== url.origin) {
      headers.delete('authorization')
      headers.delete('cookie')
      headers.delete('host')
    }
    url = next
  }
  throw new RequestError('invalid_response', `It redirected more than ${MAX_REDIRECTS} times`)
}

/**
 * Sends one request, without following a redirect. It looks up the IP address, checks it, and calls that
 * same address, as a second lookup could give another.
 */
async function fetchOnce(
  url: URL,
  request: FetchRequest,
  { allowPrivateAddresses }: RequestOptions,
): Promise<Response> {
  const { address } = await lookup(url.hostname, { family: 4 })
  if (!allowPrivateAddresses && !isPublicAddress(address)) {
    throw new RequestError('blocked', "This address is private, so Curlprit can't call it")
  }

  const target = new URL(url)
  target.hostname = address
  // The server and its certificate go by the host name, not by the address.
  const headers = new Headers(request.headers)
  if (!headers.has('host')) headers.set('host', url.host)
  return fetch(target, {
    ...request,
    headers,
    tls: { serverName: url.hostname },
    redirect: 'manual',
    // Bun would otherwise reuse connections, hiding connection problems and skewing durations.
    keepalive: false,
  })
}
