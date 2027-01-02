import { expect, test } from 'vite-plus/test'

import type { Assertion } from '@curlprit/db/checks'

import {
  describeAssertion,
  formatDuration,
  formatElapsed,
  formatInterval,
  formatTime,
  formatTimeAgo,
  formatUptime,
} from './check-format'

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

test('formats a response time', () => {
  expect(formatDuration(98)).toBe('98 ms')
  expect(formatDuration(10_000)).toBe('10,000 ms')
})

test.each([
  [-5, '0s'],
  [45, '45s'],
  [725, '12m 5s'],
  [10_800, '3h 0m'],
  [187_200, '2d 4h'],
])('formats %s elapsed seconds as %s', (seconds, text) => {
  const from = '2026-01-01T10:00:00.000Z'
  const to = Date.parse(from) + seconds * 1_000
  expect(formatElapsed(from, to)).toBe(text)
  expect(formatElapsed(from, new Date(to).toISOString())).toBe(text)
})

test.each([
  [-5, '0 seconds ago'],
  [1, '1 second ago'],
  [59.9, '59 seconds ago'],
  [60, '1 minute ago'],
  [450, '7 minutes ago'],
  [3_599, '59 minutes ago'],
  [7_200, '2 hours ago'],
  [86_399, '23 hours ago'],
  [86_400, '1 day ago'],
  [864_000, '10 days ago'],
])('formats a time %s seconds back as %s', (seconds, text) => {
  const time = '2026-01-01T10:00:00.000Z'
  expect(formatTimeAgo(time, Date.parse(time) + seconds * 1_000)).toBe(text)
})

test('formats a time with its date and seconds', () => {
  const text = formatTime(new Date(2026, 11, 23, 10, 2, 7).toISOString())
  expect(text).toMatch(/2026/)
  expect(text).toMatch(/10:02:07/)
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

test.each([
  [10, 0, '100%'],
  [0, 3, '0%'],
  [9_931, 69, '99.31%'],
  // Rounded down: 100% means nothing failed.
  [99_999, 1, '99.99%'],
])('formats %i passed and %i failed as %s', (passed, failed, text) => {
  expect(formatUptime(passed, failed)).toBe(text)
})
