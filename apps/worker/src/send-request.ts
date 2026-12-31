// Sends a check's request and reports what happened. No database access.
import type { LookupAddress } from 'node:dns'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

import type { HttpConfig, RunErrorType } from '@curlprit/db/checks'

import { isPublicAddress } from './public-address'

const MAX_BODY_BYTES = 1024 * 1024
const MAX_REDIRECTS = 20
const USER_AGENT = 'Curlprit/1.0'

export type ReceivedResponse = {
  status: number
  /** By lowercase name, with cookie values masked. */
  headers: Record<string, string>
  /** Incomplete if the request failed while reading it. */
  body: string
}

export type RequestFailure = {
  type: Exclude<RunErrorType, 'assertion' | 'internal' | 'worker_lost' | 'never_started'>
  message: string
}

export type RequestResult = {
  /** From sending the request until the body is fully read, or until it failed. */
  durationMs: number
} & (
  | { failure: null; response: ReceivedResponse }
  /** `response` is null if the headers never arrived. */
  | { failure: RequestFailure; response: ReceivedResponse | null }
)

export type RequestOptions = {
  /** For local development. Anyone can create checks, so elsewhere they could read internal services. */
  allowPrivateAddresses?: boolean
}

/**
 * Never throws because of the API: that is a `failure`. It does throw if the request can't be built,
 * which the API isn't to blame for.
 */
export async function sendRequest(
  config: HttpConfig,
  timeoutMs: number,
  options: RequestOptions = {},
): Promise<RequestResult> {
  const headers = new Headers()
  for (const { name, value } of config.headers) headers.append(name, value)
  if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT)
  if (config.body?.type === 'json' && !headers.has('content-type')) {
    headers.set('content-type', 'application/json')
  }

  const decoder = new TextDecoder()
  let head: Omit<ReceivedResponse, 'body'> | null = null
  let body = ''
  let bytes = 0
  let failure: RequestFailure | null = null

  const startedAt = performance.now()
  // `fetch` resolves once the headers arrive. The same signal also stops a body that stalls after that.
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const response = await followRedirects(config, headers, signal, options)
    head = { status: response.status, headers: Object.fromEntries(response.headers.entries()) }
    const cookieNames = response.headers.getSetCookie().map((cookie) => cookie.split('=', 1)[0])
    if (cookieNames.length > 0) {
      head.headers['set-cookie'] = cookieNames.map((name) => `${name}=***`).join(', ')
    }
    // Chunks are already unzipped, so this limits memory rather than network traffic.
    for await (const chunk of response.body ?? []) {
      bytes += chunk.byteLength
      body += decoder.decode(chunk, { stream: true })
      if (bytes > MAX_BODY_BYTES) {
        failure = {
          type: 'response_too_large',
          message: 'The response body is larger than 1 MB',
        }
        break
      }
    }
    body += decoder.decode()
  } catch (error) {
    failure = signal.aborted
      ? { type: 'timeout', message: `No complete response within ${timeoutMs} ms` }
      : describeFailure(error)
  }

  const durationMs = Math.round(performance.now() - startedAt)
  const response = head && { ...head, body }
  if (failure) return { durationMs, failure, response }
  if (!response) throw new Error('The request ended without a response or a failure')
  return { durationMs, failure: null, response }
}

/** Like `redirect: 'follow'`, which can't be used because every address has to be checked. */
async function followRedirects(
  config: HttpConfig,
  originalHeaders: Headers,
  signal: AbortSignal,
  options: RequestOptions,
): Promise<Response> {
  const headers = new Headers(originalHeaders)
  let url = new URL(config.url)
  let method: string = config.method
  let body = config.body?.content

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const response = await fetchChecked(url, { method, headers, body, signal }, options)
    const location = response.headers.get('location')
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response
    await response.body?.cancel()

    if (!URL.canParse(location, url.href)) throw new RequestError('BadRedirect')
    const next = new URL(location, url)
    if (!/^https?:$/.test(next.protocol)) throw new RequestError('BadRedirect')

    // The same rules as `fetch`.
    if (
      (response.status === 303 && method !== 'GET' && method !== 'HEAD') ||
      ([301, 302].includes(response.status) && method === 'POST')
    ) {
      method = 'GET'
      body = undefined
      headers.delete('content-type')
    }
    if (next.origin !== url.origin) {
      for (const name of ['authorization', 'cookie', 'host']) headers.delete(name)
    }
    url = next
  }
  throw new RequestError('TooManyRedirects')
}

/**
 * Calls the address behind the host name, unless it's private. The request goes to the address that was
 * checked: a second lookup could give another one.
 */
async function fetchChecked(
  url: URL,
  init: { method: string; headers: Headers; body?: string; signal: AbortSignal },
  { allowPrivateAddresses }: RequestOptions,
): Promise<Response> {
  // An IPv6 address has brackets in a URL.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = await new Promise<LookupAddress[]>((resolve, reject) => {
    // A lookup has no timeout of its own.
    init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })
    lookup(host, { all: true, order: 'ipv4first' }).then(resolve, reject)
  })
  if (!allowPrivateAddresses && !addresses.every(({ address }) => isPublicAddress(address))) {
    throw new RequestError('PrivateAddress')
  }
  const [first] = addresses
  if (!first) throw new RequestError('ENOTFOUND')

  const target = new URL(url)
  target.hostname = first.family === 6 ? `[${first.address}]` : first.address
  const headers = new Headers(init.headers)
  if (!headers.has('host')) headers.set('host', url.host)
  return fetch(target, {
    ...init,
    headers,
    redirect: 'manual',
    // Bun would otherwise reuse connections, hiding connection problems and skewing durations.
    keepalive: false,
    // The certificate has to be for the host name, not for the address.
    tls: isIP(host) ? undefined : { serverName: host },
  })
}

/** Has a code, like the errors of `fetch`, for `describeFailure`. */
class RequestError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

/**
 * Classifies an error thrown by `fetchChecked`. Bun puts a code on the error and Node on its cause, and they
 * often use different codes for the same problem. Exported for tests.
 */
export function describeFailure(error: unknown): RequestFailure {
  const source = error instanceof Error && error.cause instanceof Error ? error.cause : error
  const code =
    source instanceof Error && 'code' in source && typeof source.code === 'string'
      ? source.code
      : ''

  if (code === 'PrivateAddress') {
    return { type: 'blocked', message: "This address is private, so Curlprit can't call it" }
  }
  if (/^(ENOTFOUND|EAI_)/.test(code)) {
    return { type: 'dns', message: "The host name couldn't be found" }
  }
  if (/CERT|SSL|TLS|UNABLE_TO_/.test(code)) {
    return { type: 'tls', message: `The secure connection failed (${code})` }
  }
  if (/redirect/i.test(code)) {
    return { type: 'invalid_response', message: "The redirect couldn't be followed" }
  }
  if (/^Z_|^ERR__ERROR|zlib|brotli|zstd/i.test(code)) {
    return { type: 'invalid_response', message: "The response body couldn't be decompressed" }
  }
  if (/^HPE_|malformed/i.test(code)) {
    return { type: 'invalid_response', message: "The response wasn't valid HTTP" }
  }
  if (/refused/i.test(code)) {
    return { type: 'connection', message: 'The connection was refused' }
  }
  if (/^(ECONNRESET|EPIPE|UND_ERR_SOCKET)$/.test(code)) {
    return { type: 'connection', message: 'The connection was closed before the response finished' }
  }
  return { type: 'connection', message: `The connection failed${code && ` (${code})`}` }
}
