import { expect, test } from 'vite-plus/test'

import type { Assertion } from '@curlprit/db/checks'

import { describeAssertion, formatInterval } from './check-format'

test.each([
  [10, '10 seconds'],
  [30, '30 seconds'],
  [60, '1 minute'],
  [90, '90 seconds'],
  [300, '5 minutes'],
  [3_600, '1 hour'],
  [5_400, '90 minutes'],
  [86_400, '24 hours'],
])('formats an interval of %s seconds as %s', (seconds, text) => {
  expect(formatInterval(seconds)).toBe(text)
})

test.each<[Assertion, string]>([
  [{ source: 'status', operator: 'equals', value: 200 }, 'Status is 200'],
  [{ source: 'status', operator: 'not_equals', value: 500 }, 'Status is not 500'],
  [{ source: 'json', operator: 'equals', path: '$.id', value: 42 }, '$.id is 42'],
  [{ source: 'json', operator: 'equals', path: '$.id', value: '42' }, '$.id is "42"'],
  [{ source: 'json', operator: 'equals', path: '$.ok', value: true }, '$.ok is true'],
  [{ source: 'json', operator: 'equals', path: '$.gone', value: null }, '$.gone is null'],
  [{ source: 'json', operator: 'equals', path: '$.sku', value: 'a1' }, '$.sku is "a1"'],
  [
    { source: 'json', operator: 'contains', path: '$.name', value: 'shoe' },
    '$.name contains "shoe"',
  ],
  [{ source: 'json', operator: 'matches', path: '$.id', value: '^a' }, '$.id matches /^a/'],
])('describes %j', (assertion, text) => {
  expect(describeAssertion(assertion)).toBe(text)
})
