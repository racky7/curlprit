import { describe, expect, test } from 'vite-plus/test'

import type { Assertion, AssertionResult } from '@curlprit/db/checks'

import { openedText, recoveredText, type FailedRun } from './notification-text'

const WEB_ORIGIN = 'https://curlprit.example.com'
const STARTED_AT = new Date('2026-01-01T12:49:00Z')
const check = {
  name: 'Orders API',
  config: {
    method: 'GET' as const,
    url: 'https://user:hunter2@api.shop.com/orders?key=hunter2',
    headers: [{ name: 'X-Api-Key', value: 'hunter2' }],
    body: null,
  },
}
const incident = { id: 'incident-1', startedAt: STARTED_AT, recoveredAt: null }

const statusIs = (value: number): Assertion => ({ source: 'status', operator: 'equals', value })
const jsonIs = (path: string, value: string): Assertion => ({
  source: 'json',
  path,
  operator: 'equals',
  value,
})
const result = (assertion: Assertion, actual: string, passed = false): AssertionResult => ({
  assertion,
  actual,
  passed,
  error: null,
})
const failedRun = (...assertionResults: AssertionResult[]): FailedRun => ({
  errorType: 'assertion',
  errorMessage: 'Some assertions failed',
  assertionResults,
})

describe('openedText', () => {
  test('says what failed, since when, and links to the incident', () => {
    const text = openedText(check, incident, failedRun(result(statusIs(200), '503')), WEB_ORIGIN)
    expect(text.split('\n')).toEqual([
      ':red_circle: *Orders API is failing*',
      '`GET api.shop.com/orders`',
      'Expected status 200, got 503',
      'Failing since <!date^1767271740^{time}|2026-01-01T12:49:00.000Z> · <https://curlprit.example.com/incidents/incident-1|View incident>',
    ])
  })

  test.each<[string, FailedRun | undefined, string]>([
    [
      'a status to avoid',
      failedRun(result({ source: 'status', operator: 'not_equals', value: 500 }, '500')),
      'Expected status other than 500, got 500',
    ],
    [
      'a JSON value, without showing it',
      failedRun(result(jsonIs('$.token', 'hunter2'), '"hunter2"')),
      "$.token didn't match",
    ],
    [
      'the first of several, skipping those that passed',
      failedRun(
        result(statusIs(200), '200', true),
        result(jsonIs('$.a', 'x'), '"y"'),
        result(jsonIs('$.b', 'x'), '"y"'),
        result(jsonIs('$.c', 'x'), '"y"'),
      ),
      "$.a didn't match, and 2 more",
    ],
    [
      'a request that got no response',
      {
        errorType: 'timeout',
        errorMessage: 'No complete response within 1000 ms',
        assertionResults: null,
      },
      'No complete response within 1000 ms',
    ],
    ['a run that is gone', undefined, 'The check failed'],
  ])('describes %s', (_, run, expected) => {
    const text = openedText(check, incident, run, WEB_ORIGIN)
    expect(text.split('\n')[2]).toBe(expected)
    expect(text).not.toContain('hunter2')
  })

  test("a check's name can't notify the channel", () => {
    const text = openedText({ ...check, name: 'A & <!channel>' }, incident, undefined, WEB_ORIGIN)
    expect(text).toContain('*A &amp; &lt;!channel&gt; is failing*')
  })
})

describe('recoveredText', () => {
  test.each([
    [261, '4m 21s'],
    [30, '30s'],
    [2 * 86_400 + 3 * 3600, '2d 3h'],
  ])('after %i seconds says how long it failed', (seconds, duration) => {
    const recoveredAt = new Date(STARTED_AT.getTime() + seconds * 1000)
    const [title, details] = recoveredText(check, { ...incident, recoveredAt }, WEB_ORIGIN).split(
      '\n',
    )
    expect(title).toBe(':large_green_circle: *Orders API recovered*')
    expect(details).toContain(`Failed for ${duration} · passing since <!date^`)
    expect(details).toContain('/incidents/incident-1|View incident>')
  })
})
