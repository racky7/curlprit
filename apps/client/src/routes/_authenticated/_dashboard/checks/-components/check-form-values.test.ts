import { describe, expect, test } from 'vite-plus/test'

import { createCheckSchema, type Assertion, type CreateCheck } from '@curlprit/db/checks'

import {
  checkFormDefaults,
  toCheckFormValues,
  toCreateCheckInput,
  validateCheckForm,
  type AssertionValues,
  type CheckFormValues,
} from './check-form-values'

const { config } = checkFormDefaults

function values(
  overrides: Partial<Omit<CheckFormValues, 'config'>> = {},
  configOverrides: Partial<CheckFormValues['config']> = {},
): CheckFormValues {
  return {
    ...checkFormDefaults,
    name: 'Health check',
    ...overrides,
    config: { ...config, url: 'https://api.example.com/health', ...configOverrides },
  }
}

const json = (value: string, operator: AssertionValues['operator'] = 'equals') => ({
  source: 'json' as const,
  operator,
  path: '$.id',
  value,
})
const status = (value: string) => ({
  source: 'status' as const,
  operator: 'equals' as const,
  path: '',
  value,
})
const errors = (input: CheckFormValues) => validateCheckForm(input)?.fields

describe('toCreateCheckInput', () => {
  test('the defaults only need a name and a URL', () => {
    expect(errors(values())).toBeUndefined()
    expect(createCheckSchema.parse(toCreateCheckInput(values()))).toEqual({
      name: 'Health check',
      type: 'http',
      config: { method: 'GET', url: 'https://api.example.com/health', headers: [], body: null },
      assertions: [],
      intervalSeconds: 60,
      timeoutMs: 10_000,
      isActive: true,
    })
  })

  test('reads the timeout as a number, and a blank one as an error', () => {
    expect(toCreateCheckInput(values({ timeoutMs: '2500' })).timeoutMs).toBe(2_500)
    expect(toCreateCheckInput(values({ timeoutMs: ' ' })).timeoutMs).toBeNaN()
  })

  test('sends a body only for methods that allow one', () => {
    const body = { type: 'json' as const, content: '{"a":1}' }
    const sent = (overrides: Partial<CheckFormValues['config']>) =>
      toCreateCheckInput(values({}, overrides)).config.body
    expect(sent({ method: 'POST', body })).toEqual(body)
    expect(sent({ method: 'GET', body })).toBeNull()
    expect(sent({ method: 'POST', body: { type: 'none', content: 'left over' } })).toBeNull()
  })

  test.each([
    ['42', 42],
    ['true', true],
    ['null', null],
    ['"42"', '42'],
    ['paid', 'paid'],
    ['', ''],
    ['{"a":1}', '{"a":1}'],
    ['[1]', '[1]'],
  ])('reads the JSON equals value %s as %j', (text, value) => {
    expect(toCreateCheckInput(values({ assertions: [json(text)] })).assertions).toEqual([
      { source: 'json', operator: 'equals', path: '$.id', value },
    ])
  })

  test.each(['contains', 'matches'] as const)('%s always compares text', (operator) => {
    const input = toCreateCheckInput(values({ assertions: [json('42', operator)] }))
    expect(input.assertions).toEqual([{ source: 'json', operator, path: '$.id', value: '42' }])
  })

  test('sends a status as a number, without a path', () => {
    expect(toCreateCheckInput(values({ assertions: [status('201')] })).assertions).toEqual([
      { source: 'status', operator: 'equals', value: 201 },
    ])
  })
})

describe('toCheckFormValues', () => {
  const saved: CreateCheck = {
    name: 'Create order',
    type: 'http',
    config: {
      method: 'POST',
      url: 'https://api.example.com/orders',
      headers: [{ name: 'Accept', value: '*/*' }],
      body: { type: 'json', content: '{"sku":"a1"}' },
    },
    assertions: [],
    intervalSeconds: 45,
    timeoutMs: 2_500,
    isActive: false,
  }
  const roundTrip = (check: CreateCheck) => toCreateCheckInput(toCheckFormValues(check))

  test.each([
    ['a JSON body', saved.config.body],
    ['a raw body', { type: 'raw' as const, content: 'sku=a1' }],
    ['no body', null],
  ])('an unchanged check with %s saves as it was', (_case, body) => {
    const check = { ...saved, config: { ...saved.config, body } }
    expect(roundTrip(check)).toEqual(check)
  })

  test.each<Assertion>([
    { source: 'status', operator: 'not_equals', value: 500 },
    { source: 'json', operator: 'contains', path: '$.id', value: '42' },
    { source: 'json', operator: 'matches', path: '$.id', value: '^"a"$' },
    ...[42, '42', true, 'true', null, 'null', 'paid', '', '"42"', '{"a":1}'].map((value) => ({
      source: 'json' as const,
      operator: 'equals' as const,
      path: '$.id',
      value,
    })),
  ])('an unchanged assertion saves as it was: %j', (assertion) => {
    expect(roundTrip({ ...saved, assertions: [assertion] }).assertions).toEqual([assertion])
  })

  test('shows text without quotes unless it would read as another value', () => {
    const shown = (value: string) =>
      toCheckFormValues({
        ...saved,
        assertions: [{ source: 'json', operator: 'equals', path: '$.id', value }],
      }).assertions[0]?.value
    expect(shown('paid')).toBe('paid')
    expect(shown('42')).toBe('"42"')
  })
})

describe('validateCheckForm', () => {
  test('an untouched form asks for a name and a URL', () => {
    expect(errors(checkFormDefaults)).toEqual({
      name: 'Enter a name',
      'config.url': 'Enter a valid http or https URL',
    })
  })

  test('puts each error on the field that caused it', () => {
    const input = values(
      { timeoutMs: '', assertions: [status('200'), status('')] },
      {
        method: 'POST',
        headers: [
          { name: 'Accept', value: '*/*' },
          { name: 'X Bad', value: '' },
        ],
        body: { type: 'json', content: '{oops' },
      },
    )
    expect(errors(input)).toEqual({
      timeoutMs: 'Enter a whole number from 1000 to 30000 milliseconds',
      'config.headers[1].name': 'Enter a valid header name',
      'config.body.content': 'Enter valid JSON',
      'assertions[1].value': 'Enter a status code from 100 to 599',
    })
  })

  test('puts a rule about all assertions on the list', () => {
    expect(errors(values({ assertions: [json('1')] }, { method: 'HEAD' }))).toEqual({
      assertions: 'HEAD responses have no body to assert on',
    })
  })
})
