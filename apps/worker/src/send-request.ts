// Sends a check's request and reports what happened. No database access.
import type { HttpConfig, RunErrorType } from '@curlprit/db/checks'

const MAX_BODY_BYTES = 1024 * 1024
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

/**
 * Never throws because of the API: that is a `failure`. It does throw if the request can't be built,
 * which the API isn't to blame for.
 */
export async function sendRequest(config: HttpConfig, timeoutMs: number): Promise<RequestResult> {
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
    const response = await fetch(config.url, {
      method: config.method,
      headers,
      body: config.body?.content,
      redirect: 'follow',
      signal,
      // Bun would otherwise reuse connections, hiding connection problems and skewing durations.
      keepalive: false,
    })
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

/**
 * Classifies an error thrown by `fetch`. Bun puts a code on the error and Node on its cause, and they
 * often use different codes for the same problem. Exported for tests.
 */
export function describeFailure(error: unknown): RequestFailure {
  const source = error instanceof Error && error.cause instanceof Error ? error.cause : error
  const message = source instanceof Error ? source.message : ''
  const code =
    source instanceof Error && 'code' in source && typeof source.code === 'string'
      ? source.code
      : ''

  if (/^(ENOTFOUND|EAI_)/.test(code)) {
    return { type: 'dns', message: "The host name couldn't be found" }
  }
  if (/CERT|SSL|TLS|UNABLE_TO_/.test(code)) {
    return { type: 'tls', message: `The secure connection failed (${code})` }
  }
  // Node gives redirect errors no code, only a message.
  if (/redirect/i.test(code) || /redirect count|URL scheme/.test(message)) {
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
