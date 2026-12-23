import { describe, expect, test } from 'vite-plus/test'

import { createCheckSchema, updateCheckSchema } from './checks'

const valid = {
  name: 'Health check',
  type: 'http',
  config: { method: 'GET', url: 'https://api.example.com/health' },
  intervalSeconds: 60,
}

const accepts = (input: unknown) => createCheckSchema.safeParse(input).success
const withConfig = (config: object) => ({ ...valid, config: { ...valid.config, ...config } })
const withAssertion = (assertion: object) => ({ ...valid, assertions: [assertion] })

describe('createCheckSchema', () => {
  test('fills in defaults and trims the name', () => {
    expect(createCheckSchema.parse({ ...valid, name: '  Health check ' })).toEqual({
      name: 'Health check',
      type: 'http',
      config: {
        method: 'GET',
        url: 'https://api.example.com/health',
        headers: [],
        body: null,
      },
      assertions: [],
      intervalSeconds: 60,
      timeoutMs: 10_000,
      isActive: true,
    })
  })

  test('rejects a blank name and an unknown type', () => {
    expect(accepts({ ...valid, name: '   ' })).toBe(false)
    expect(accepts({ ...valid, type: 'tcp' })).toBe(false)
  })

  test.each([
    [9, false],
    [10, true],
    [10.5, false],
    [86_400, true],
    [86_401, false],
  ])('interval of %s seconds: accepted is %s', (intervalSeconds, expected) => {
    expect(accepts({ ...valid, intervalSeconds })).toBe(expected)
  })

  test.each([
    [999, false],
    [1_000, true],
    [30_000, true],
    [30_001, false],
  ])('timeout of %s ms: accepted is %s', (timeoutMs, expected) => {
    expect(accepts({ ...valid, timeoutMs })).toBe(expected)
  })

  test('the timeout may equal the interval but not exceed it', () => {
    expect(accepts({ ...valid, intervalSeconds: 10, timeoutMs: 10_000 })).toBe(true)
    expect(accepts({ ...valid, intervalSeconds: 10, timeoutMs: 10_001 })).toBe(false)
  })
})

describe('messages people see for out-of-range values', () => {
  const messages = (input: unknown) =>
    createCheckSchema.safeParse(input).error?.issues.map(({ message }) => message)

  test('name', () => {
    expect(messages({ ...valid, name: 'a'.repeat(201) })).toEqual(['Use 200 characters or fewer'])
  })

  test.each([Number.NaN, 0, 1_000.5, 30_001])('timeout of %s', (timeoutMs) => {
    expect(messages({ ...valid, timeoutMs })).toEqual([
      'Enter a whole number from 1000 to 30000 milliseconds',
    ])
  })

  test.each([Number.NaN, 99, 200.5, 600])('status of %s', (value) => {
    expect(messages(withAssertion({ source: 'status', operator: 'equals', value }))).toEqual([
      'Enter a status code from 100 to 599',
    ])
  })
})

describe('http config', () => {
  test('accepts only http and https URLs', () => {
    expect(accepts(withConfig({ url: 'http://localhost:4100/api/health' }))).toBe(true)
    expect(accepts(withConfig({ url: 'ftp://example.com' }))).toBe(false)
    expect(accepts(withConfig({ url: '/health' }))).toBe(false)
  })

  test.each(['POST', 'PUT', 'PATCH', 'DELETE'])('%s may have a body', (method) => {
    expect(accepts(withConfig({ method, body: { type: 'json', content: '{"a":1}' } }))).toBe(true)
  })

  test.each(['GET', 'HEAD', 'OPTIONS'])('%s may not have a body', (method) => {
    expect(accepts(withConfig({ method, body: { type: 'raw', content: 'a' } }))).toBe(false)
  })

  test('a JSON body must parse; a raw body is free text', () => {
    const body = (type: string) => withConfig({ method: 'POST', body: { type, content: '{oops' } })
    expect(accepts(body('json'))).toBe(false)
    expect(accepts(body('raw'))).toBe(true)
  })

  test('rejects header names and values that would break the request', () => {
    const header = (name: string, value: string) => withConfig({ headers: [{ name, value }] })
    expect(accepts(header('X-Api-Key', 'abc'))).toBe(true)
    expect(accepts(header('', 'abc'))).toBe(false)
    expect(accepts(header('X Api Key', 'abc'))).toBe(false)
    expect(accepts(header('X-Api-Key', 'abc\r\nX-Other: 1'))).toBe(false)
  })
})

describe('assertions', () => {
  test('status supports equals and not_equals only', () => {
    const status = (operator: string, value: number) =>
      withAssertion({ source: 'status', operator, value })
    expect(accepts(status('equals', 200))).toBe(true)
    expect(accepts(status('not_equals', 500))).toBe(true)
    expect(accepts(status('between', 200))).toBe(false)
    expect(accepts(status('equals', 99))).toBe(false)
    expect(accepts(status('equals', 600))).toBe(false)
  })

  test.each(['ok', 3, false, null])('json equals accepts %s', (value) => {
    expect(
      accepts(withAssertion({ source: 'json', path: '$.data', operator: 'equals', value })),
    ).toBe(true)
  })

  test('json supports contains and matches with text, and has no exists', () => {
    const json = (operator: string, value?: unknown) =>
      withAssertion({ source: 'json', path: '$.data.id', operator, value })
    expect(accepts(json('contains', 'abc'))).toBe(true)
    expect(accepts(json('contains', 3))).toBe(false)
    expect(accepts(json('matches', '^ord_\\d+$'))).toBe(true)
    expect(accepts(json('matches', '('))).toBe(false)
    expect(accepts(json('exists'))).toBe(false)
  })

  describe('json path', () => {
    const at = (path: string) =>
      withAssertion({ source: 'json', path, operator: 'equals', value: 1 })

    test.each([
      '$',
      '$[0].id',
      '$.items[*].id',
      "$['order id']",
      '$..id',
      '$.items[?@.id == 2].id',
    ])('accepts %s', (path) => expect(accepts(at(path))).toBe(true))

    test.each(['', 'data.id', '$.data.', '$x', '$.items[', '$.items[?]'])(
      'rejects "%s"',
      (path) => {
        const issues = createCheckSchema.safeParse(at(path)).error?.issues
        expect(issues).toMatchObject([
          {
            path: ['assertions', 0, 'path'],
            message: 'Enter a valid JSON path, such as $.data.id',
          },
        ])
      },
    )
  })

  test('HEAD has no response body, so only status can be asserted', () => {
    const head = (assertion: object) => ({
      ...withConfig({ method: 'HEAD' }),
      assertions: [assertion],
    })
    expect(accepts(head({ source: 'status', operator: 'equals', value: 200 }))).toBe(true)
    expect(accepts(head({ source: 'json', path: '$', operator: 'equals', value: 1 }))).toBe(false)
  })
})

describe('updateCheckSchema', () => {
  test('keeps only what was sent, without filling in defaults', () => {
    expect(updateCheckSchema.parse({ isActive: false })).toEqual({ isActive: false })
    expect(updateCheckSchema.parse({ name: ' New name ' })).toEqual({ name: 'New name' })
  })

  test('rejects an empty edit, unknown fields and a change of type', () => {
    expect(updateCheckSchema.safeParse({}).success).toBe(false)
    expect(updateCheckSchema.safeParse({ colour: 'red' }).success).toBe(false)
    expect(updateCheckSchema.safeParse({ type: 'http' }).success).toBe(false)
  })

  test('applies the same field rules as create', () => {
    expect(updateCheckSchema.safeParse({ intervalSeconds: 5 }).success).toBe(false)
    expect(updateCheckSchema.safeParse({ name: ' ' }).success).toBe(false)
  })
})
