import { expect, test } from 'vite-plus/test'

import { createLogger } from './index'

/** A logger that writes to memory, and a way to read back the lines it wrote. */
function memoryLogger(fields = {}, level = 'info') {
  const lines: string[] = []
  const destination = { write: (line: string) => void lines.push(line) }
  const logger = createLogger(fields, { level, destination })
  return { logger, entries: () => lines.map((line) => JSON.parse(line)) }
}

test('writes one JSON entry with a readable level, an ISO time and the base fields', () => {
  const { logger, entries } = memoryLogger({ service: 'worker' })
  logger.info({ count: 2 }, 'runs scheduled')
  expect(entries()).toEqual([
    {
      level: 'info',
      time: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      service: 'worker',
      count: 2,
      msg: 'runs scheduled',
    },
  ])
})

test('leaves out lines below its level', () => {
  const { logger, entries } = memoryLogger({}, 'warn')
  logger.info('hidden')
  logger.warn('shown')
  expect(entries().map(({ msg }) => msg)).toEqual(['shown'])
})

test('child loggers add their fields to every line', () => {
  const { logger, entries } = memoryLogger({ service: 'worker' })
  logger.child({ runId: 'run-1' }).info('started')
  expect(entries()).toMatchObject([{ service: 'worker', runId: 'run-1' }])
})

test.each([
  'authorization',
  'Authorization',
  'cookie',
  'Cookie',
  'set-cookie',
  'Set-Cookie',
  'password',
  'token',
  'apiKey',
])('redacts %s up to two objects deep', (key) => {
  const { logger, entries } = memoryLogger()
  const secret = { [key]: 's3cret' }
  logger.info({ ...secret, headers: secret, request: { headers: secret } }, 'request sent')
  const redacted = { [key]: '[Redacted]' }
  expect(entries()).toMatchObject([
    { ...redacted, headers: redacted, request: { headers: redacted } },
  ])
})

test('logs what identifies an error, including the code of its cause', () => {
  const { logger, entries } = memoryLogger()
  const cause = Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' })
  logger.error({ err: new TypeError('fetch failed', { cause }) }, 'request failed')
  expect(entries()[0].err).toEqual({
    name: 'TypeError',
    message: 'fetch failed',
    stack: expect.stringContaining('fetch failed'),
    cause: { name: 'Error', code: 'ECONNREFUSED' },
  })
})

test('leaves out error properties that can hold row values', () => {
  const { logger, entries } = memoryLogger()
  const detail = 'Failing row contains (s3cret)'
  const cause = Object.assign(new Error('params: s3cret'), { params: ['s3cret'] })
  const err = Object.assign(new Error('violates check', { cause }), { code: '23514', detail })
  logger.error({ err }, 'request failed')
  expect(entries()[0].err.code).toBe('23514')
  expect(JSON.stringify(entries())).not.toContain('s3cret')
})

test('does not throw on circular or BigInt fields', () => {
  const { logger, entries } = memoryLogger()
  const circular: Record<string, unknown> = { size: 1n }
  circular.self = circular
  logger.info({ circular }, 'odd fields')
  expect(entries()).toMatchObject([{ msg: 'odd fields' }])
})
