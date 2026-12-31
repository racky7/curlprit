import { execFile, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { AddressInfo, Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'

import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vite-plus/test'

import type { HttpConfig } from '@curlprit/db/checks'

import { isPublicAddress } from './public-address'
import { describeFailure, sendRequest } from './send-request'

vi.mock('./public-address', { spy: true })

const TIMEOUT_MS = 2_000
const SHORT_TIMEOUT_MS = 200
const MEGABYTE = 1024 * 1024

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => {
      if ('closeAllConnections' in server) (server.closeAllConnections as () => void)()
      return new Promise((resolve) => server.close(resolve))
    }),
  )
})

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  servers.push(server)
  return (server.address() as AddressInfo).port
}

async function serve(handler: (request: IncomingMessage, response: ServerResponse) => void) {
  return `http://127.0.0.1:${await listen(createServer(handler))}`
}

function get(url: string, overrides: Partial<HttpConfig> = {}): HttpConfig {
  return { method: 'GET', url, headers: [], body: null, ...overrides }
}

/** The servers of these tests are on this machine, so private addresses have to be allowed. */
function send(config: HttpConfig, timeoutMs: number) {
  return sendRequest(config, timeoutMs, { allowPrivateAddresses: true })
}

/** Answers with what it received. */
const echo = () =>
  serve((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () =>
      response.end(JSON.stringify({ method: request.method, headers: request.headers, body })),
    )
  })

async function sendToEcho(overrides: Partial<HttpConfig>) {
  const { response } = await send(get(await echo(), overrides), TIMEOUT_MS)
  return JSON.parse(response?.body ?? '') as {
    method: string
    headers: Record<string, string>
    body: string
  }
}

function createCertificate(host: string) {
  const directory = mkdtempSync(join(tmpdir(), 'curlprit-tls-'))
  try {
    const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')]
    const options = ['-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1']
    const names = ['-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`]
    execFileSync('openssl', ['req', ...options, ...names, '-keyout', key, '-out', cert], {
      stdio: 'ignore',
    })
    return { key: readFileSync(key), cert: readFileSync(cert) }
  } finally {
    rmSync(directory, { recursive: true })
  }
}

describe('the request', () => {
  test('uses the method, headers and body of the check', async () => {
    const received = await sendToEcho({
      method: 'POST',
      headers: [{ name: 'X-Team', value: 'core' }],
      body: { type: 'json', content: '{"a":1}' },
    })
    expect(received).toMatchObject({
      method: 'POST',
      body: '{"a":1}',
      headers: {
        'x-team': 'core',
        'user-agent': 'Curlprit/1.0',
        'content-type': 'application/json',
      },
    })
  })

  test('lets the check replace the default headers', async () => {
    const { headers } = await sendToEcho({
      method: 'POST',
      headers: [
        { name: 'user-agent', value: 'custom' },
        { name: 'Content-Type', value: 'application/ld+json' },
      ],
      body: { type: 'json', content: '{}' },
    })
    expect(headers).toMatchObject({
      'user-agent': 'custom',
      'content-type': 'application/ld+json',
    })
  })

  test('throws when it cannot be built, since the API is not at fault', async () => {
    const config = get('http://127.0.0.1', { headers: [{ name: 'X-Name', value: '✓' }] })
    await expect(send(config, TIMEOUT_MS)).rejects.toThrow()
  })
})

describe('a response', () => {
  test('has its status, headers and body', async () => {
    const url = await serve((_, response) => {
      response.writeHead(503, { 'X-Region': 'eu' })
      response.end('down')
    })
    const result = await send(get(url), TIMEOUT_MS)
    expect(result).toMatchObject({
      failure: null,
      response: { status: 503, headers: { 'x-region': 'eu' }, body: 'down' },
    })
  })

  test('has masked cookies', async () => {
    const url = await serve((_, response) => {
      response.setHeader('Set-Cookie', ['session=secret1; Path=/', 'theme=secret2'])
      response.end()
    })
    const { response } = await send(get(url), TIMEOUT_MS)
    expect(response?.headers['set-cookie']).toBe('session=***, theme=***')
  })

  test('is the final one after a redirect', async () => {
    const url = await serve((request, response) => {
      if (request.url === '/end') response.end('arrived')
      else response.writeHead(302, { location: '/end' }).end()
    })
    const { response } = await send(get(url), TIMEOUT_MS)
    expect(response).toMatchObject({ status: 200, body: 'arrived' })
  })

  test.each([
    ['a 204', 'GET', 204],
    ['a HEAD request', 'HEAD', 200],
  ] as const)('has an empty body for %s', async (_, method, status) => {
    const url = await serve((_request, response) => response.writeHead(status).end())
    const result = await send(get(url, { method }), TIMEOUT_MS)
    expect(result).toMatchObject({ failure: null, response: { status, body: '' } })
  })

  test('can be exactly 1 MB', async () => {
    const url = await serve((_, response) => response.end('a'.repeat(MEGABYTE)))
    const { failure, response } = await send(get(url), TIMEOUT_MS)
    expect(failure).toBeNull()
    expect(response?.body).toHaveLength(MEGABYTE)
  })

  test('takes as long as its body', async () => {
    const url = await serve((_, response) => {
      response.write('a')
      setTimeout(() => response.end('b'), 150)
    })
    const { durationMs, response } = await send(get(url), TIMEOUT_MS)
    expect(response?.body).toBe('ab')
    expect(durationMs).toBeGreaterThanOrEqual(140)
    expect(durationMs).toBeLessThan(TIMEOUT_MS)
    expect(Number.isInteger(durationMs)).toBe(true)
  })
})

describe('a timeout', () => {
  test('covers waiting for the headers', async () => {
    const url = await serve(() => {})
    const result = await send(get(url), SHORT_TIMEOUT_MS)
    expect(result).toMatchObject({
      failure: { type: 'timeout', message: 'No complete response within 200 ms' },
      response: null,
    })
    expect(result.durationMs).toBeGreaterThanOrEqual(SHORT_TIMEOUT_MS - 10)
    expect(result.durationMs).toBeLessThan(TIMEOUT_MS)
  })

  test('covers the body, and keeps what arrived', async () => {
    const url = await serve((_, response) => {
      response.write('partial')
    })
    const result = await send(get(url), SHORT_TIMEOUT_MS)
    expect(result).toMatchObject({
      failure: { type: 'timeout' },
      response: { status: 200, body: 'partial' },
    })
    expect(result.durationMs).toBeLessThan(TIMEOUT_MS)
  })
})

describe('a failure', () => {
  const failureOf = async (url: string) => (await send(get(url), TIMEOUT_MS)).failure?.type

  test('connection: nothing is listening', async () => {
    const server = createServer()
    const port = await listen(server)
    await new Promise((resolve) => server.close(resolve))
    expect(await failureOf(`http://127.0.0.1:${port}`)).toBe('connection')
  })

  test('connection: dropped partway through the body', async () => {
    const url = await serve((_, response) => {
      response.writeHead(200, { 'content-length': 100 })
      response.write('abc')
      setTimeout(() => response.destroy(), 20)
    })
    const result = await send(get(url), TIMEOUT_MS)
    expect(result).toMatchObject({ failure: { type: 'connection' }, response: { status: 200 } })
  })

  test('dns: the host does not exist', async () => {
    expect(await failureOf('http://missing.invalid')).toBe('dns')
  })

  test('tls: the certificate is self-signed', async () => {
    const server = createHttpsServer(createCertificate('localhost'))
    expect(await failureOf(`https://127.0.0.1:${await listen(server)}`)).toBe('tls')
  })

  test.each([
    ['plain', false],
    ['zipped', true],
  ])('response_too_large: over 1 MB, %s', async (_, zipped) => {
    const body = Buffer.alloc(20 * MEGABYTE, 'a')
    const url = await serve((_request, response) => {
      if (zipped) response.setHeader('content-encoding', 'gzip')
      response.end(zipped ? gzipSync(body) : body)
    })
    const { failure, response } = await send(get(url), TIMEOUT_MS)
    expect(failure).toEqual({
      type: 'response_too_large',
      message: 'The response body is larger than 1 MB',
    })
    expect(response?.body.startsWith('aaa')).toBe(true)
    expect(response?.body.length).toBeLessThan(5 * MEGABYTE)
  })

  test('invalid_response: a redirect loop', async () => {
    const url = await serve((_, response) => response.writeHead(302, { location: '/' }).end())
    expect(await failureOf(url)).toBe('invalid_response')
  })

  test('invalid_response: a redirect to a non-HTTP address', async () => {
    const url = await serve((_, response) =>
      response.writeHead(302, { location: 'ftp://127.0.0.1/' }).end(),
    )
    expect(await failureOf(url)).toBe('invalid_response')
  })

  test('invalid_response: a corrupt zipped body', async () => {
    const url = await serve((_, response) => {
      response.writeHead(200, { 'content-encoding': 'gzip' }).end('not gzip')
    })
    expect(await failureOf(url)).toBe('invalid_response')
  })
})

describe('a private address', () => {
  const blocked = {
    failure: { type: 'blocked', message: "This address is private, so Curlprit can't call it" },
    response: null,
  }

  test.each(['127.0.0.1', 'localhost', '2130706433', '[::ffff:127.0.0.1]'])(
    'is not called: %s',
    async (host) => {
      let requests = 0
      const url = await serve((_, response) => {
        requests++
        response.end()
      })
      const { port } = new URL(url)
      expect(await sendRequest(get(`http://${host}:${port}`), TIMEOUT_MS)).toMatchObject(blocked)
      expect(requests).toBe(0)
    },
  )

  test('is not called after a redirect from a public one', async () => {
    const paths: (string | undefined)[] = []
    const url = await serve((request, response) => {
      paths.push(request.url)
      response.writeHead(302, { location: '/private' }).end()
    })
    vi.mocked(isPublicAddress).mockReturnValueOnce(true)
    expect(await sendRequest(get(`${url}/public`), TIMEOUT_MS)).toMatchObject(blocked)
    expect(paths).toEqual(['/public'])
  })
})

describe('a redirect', () => {
  /** Redirects `/start` to `location`, and answers any other path with what it received. */
  const redirect = (status: number, location: string) =>
    serve((request, response) => {
      if (request.url === '/start') {
        response.writeHead(status, { location }).end()
        return
      }
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () =>
        response.end(JSON.stringify({ method: request.method, headers: request.headers, body })),
      )
    })
  const post = {
    method: 'POST',
    headers: [
      { name: 'Authorization', value: 'secret' },
      { name: 'Cookie', value: 'session=secret' },
      { name: 'X-Team', value: 'core' },
    ],
    body: { type: 'json', content: '{"a":1}' },
  } satisfies Partial<HttpConfig>

  test.each([301, 302, 303])('with status %i turns a POST into a GET', async (status) => {
    const url = await redirect(status, '/end')
    const { response } = await send(get(`${url}/start`, post), TIMEOUT_MS)
    const received = JSON.parse(response?.body ?? '')
    expect(received).toMatchObject({ method: 'GET', body: '' })
    expect(received.headers).not.toHaveProperty('content-type')
  })

  test.each([307, 308])('with status %i repeats the request', async (status) => {
    const url = await redirect(status, '/end')
    const { response } = await send(get(`${url}/start`, post), TIMEOUT_MS)
    expect(JSON.parse(response?.body ?? '')).toMatchObject({
      method: 'POST',
      body: '{"a":1}',
      headers: { authorization: 'secret', cookie: 'session=secret' },
    })
  })

  test("doesn't send credentials to another site", async () => {
    const url = await redirect(307, `${await echo()}/end`)
    const { response } = await send(get(`${url}/start`, post), TIMEOUT_MS)
    const { headers } = JSON.parse(response?.body ?? '')
    expect(headers).toMatchObject({ 'x-team': 'core' })
    expect(headers).not.toHaveProperty('authorization')
    expect(headers).not.toHaveProperty('cookie')
  })

  test.each([
    [20, null],
    [21, 'invalid_response'],
  ])('can be followed by others: %i in total', async (count, type) => {
    const url = await serve((request, response) => {
      const step = Number(request.url?.slice(1))
      if (step === count) response.end()
      else response.writeHead(302, { location: `/${step + 1}` }).end()
    })
    const { failure } = await send(get(`${url}/0`), TIMEOUT_MS)
    expect(failure?.type ?? null).toBe(type)
  })
})

// Requests go to an IP address, so the worker has to say which host it means. Node ignores that, and the
// other tests run on Node, so these start Bun.
describe('on Bun, the host', () => {
  const right = createCertificate('localhost')
  const wrong = createCertificate('other.test')
  let directory: string
  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'curlprit-ca-'))
    writeFileSync(join(directory, 'ca.pem'), `${right.cert.toString()}\n${wrong.cert.toString()}`)
  })
  afterAll(() => rmSync(directory, { recursive: true }))

  async function sendOnBun(url: string) {
    const script = `
      import { sendRequest } from ${JSON.stringify(join(import.meta.dirname, 'send-request.ts'))}
      const config = { method: 'GET', url: ${JSON.stringify(url)}, headers: [], body: null }
      const options = { allowPrivateAddresses: true }
      process.stdout.write(JSON.stringify(await sendRequest(config, ${TIMEOUT_MS}, options)))`
    const { stdout } = await promisify(execFile)('bun', ['-e', script], {
      env: { ...process.env, NODE_EXTRA_CA_CERTS: join(directory, 'ca.pem') },
    })
    return JSON.parse(stdout) as Awaited<ReturnType<typeof sendRequest>>
  }

  test('is sent to the server', async () => {
    const { port } = new URL(await echo())
    const { response } = await sendOnBun(`http://localhost:${port}`)
    expect(JSON.parse(response?.body ?? '').headers.host).toBe(`localhost:${port}`)
  })

  test('has to match the certificate', async () => {
    const servers = [right, wrong].map((certificate) =>
      createHttpsServer(certificate, (_, response) => response.end('secure')),
    )
    const [good, bad] = await Promise.all(
      servers.map(async (server) => sendOnBun(`https://localhost:${await listen(server)}`)),
    )
    expect(good).toMatchObject({ failure: null, response: { body: 'secure' } })
    expect(bad).toMatchObject({ failure: { type: 'tls' }, response: null })
  })
})

// The tests above run on Node, but the worker runs on Bun, which has its own codes.
test.each([
  ['ENOTFOUND', 'dns'],
  ['ConnectionRefused', 'connection'],
  ['ECONNRESET', 'connection'],
  ['DEPTH_ZERO_SELF_SIGNED_CERT', 'tls'],
  ['CERT_HAS_EXPIRED', 'tls'],
  ['ERR_TLS_CERT_ALTNAME_INVALID', 'tls'],
  ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'tls'],
  ['UNKNOWN_CERTIFICATE_VERIFICATION_ERROR', 'tls'],
  ['ZlibError', 'invalid_response'],
  ['SomethingNew', 'connection'],
])('describes the Bun error %s as %s', (code, type) => {
  expect(describeFailure(Object.assign(new TypeError('fetch failed'), { code })).type).toBe(type)
})
