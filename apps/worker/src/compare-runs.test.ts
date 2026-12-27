import { describe, expect, test } from 'vite-plus/test'

import type { Assertion } from '@curlprit/db/checks'

import { compareRuns, type FinishedRun } from './compare-runs'

const DUE_AT = new Date('2026-01-01T10:00:00Z')

function passed(values: Partial<FinishedRun> = {}): FinishedRun {
  return {
    id: 'pass',
    scheduledAt: DUE_AT,
    errorType: null,
    errorMessage: null,
    responseStatus: 200,
    responseHeaders: {},
    responseBody: '',
    assertionResults: [],
    ...values,
  }
}
const failed = (values: Partial<FinishedRun> = {}) =>
  passed({ id: 'failed', errorType: 'assertion', errorMessage: 'It failed', ...values })

describe('the outcome', () => {
  test('has the failure next to the newest pass', () => {
    const passes = [passed({ id: 'newest' }), passed({ id: 'older', responseStatus: 204 })]
    expect(compareRuns(failed({ responseStatus: 500 }), passes)).toEqual([
      {
        kind: 'outcome',
        runId: 'failed',
        errorType: 'assertion',
        errorMessage: 'It failed',
        status: 500,
        lastPass: { runId: 'newest', scheduledAt: DUE_AT.toISOString(), status: 200 },
      },
    ])
  })

  test('is all there is for a check that never passed', () => {
    const run = failed({ responseBody: '{"id":1}', responseHeaders: { a: '1' } })
    expect(compareRuns(run, [])).toMatchObject([{ kind: 'outcome', lastPass: null }])
  })
})

test('failed assertions have their value now and when the check last passed', () => {
  const idIs = (value: number): Assertion => ({
    source: 'json',
    path: '$.id',
    operator: 'equals',
    value,
  })
  const failure = { assertion: idIs(5), passed: false, actual: '7', error: null }
  const isNew = { ...failure, assertion: idIs(6) }
  const now = failed({ assertionResults: [failure, isNew, { ...failure, passed: true }] })
  const before = passed({ assertionResults: [{ ...failure, passed: true, actual: '5' }] })

  expect(compareRuns(now, [before])[1]).toEqual({
    kind: 'assertions',
    failed: [
      { assertion: idIs(5), actual: '7', error: null, previous: '5' },
      { assertion: idIs(6), actual: '7', error: null, previous: null },
    ],
  })
})

describe('headers', () => {
  const changes = (now: Record<string, string>, ...passes: Record<string, string>[]) => {
    const [, headers] = compareRuns(
      failed({ responseHeaders: now }),
      passes.map((responseHeaders) => passed({ responseHeaders })),
    )
    return headers?.kind === 'headers' ? headers.changes : []
  }

  test('are changed, removed or added', () => {
    const before = { 'x-version': '1', server: 'nginx', via: 'cdn' }
    expect(changes({ 'x-version': '2', via: 'cdn', 'retry-after': '30' }, before, before)).toEqual([
      { name: 'x-version', before: '1', after: '2' },
      { name: 'server', before: 'nginx', after: null },
      { name: 'retry-after', before: null, after: '30' },
    ])
  })

  test('that differ between passes, or are only sometimes there, are not a change', () => {
    const passes: Record<string, string>[] = [{ date: '10:00' }, { date: '10:01', age: '5' }]
    expect(changes({ date: '10:02' }, ...passes)).toEqual([])
    expect(changes({ date: '10:02', age: '9' }, ...passes)).toEqual([])
  })

  test('need 2 passes, as one cannot show what stays the same', () => {
    expect(changes({ date: '10:01' }, { date: '10:00' })).toEqual([])
  })
})

describe('fields', () => {
  /** After two passes that got `before` back. */
  const changes = (now: unknown, before: unknown, alsoBefore = before) => {
    const [, fields] = compareRuns(
      failed({ responseBody: JSON.stringify(now) }),
      [before, alsoBefore].map((body) => passed({ responseBody: JSON.stringify(body) })),
    )
    return fields?.kind === 'fields' ? fields.changes : []
  }

  test('are removed, added or have another type, whatever their value', () => {
    expect(changes({ userId: 1, name: null, age: 6 }, { id: 1, name: 'x', age: 5 })).toEqual([
      { name: '$.id', before: 'number', after: null },
      { name: '$.name', before: 'string', after: 'null' },
      { name: '$.userId', before: null, after: 'number' },
    ])
  })

  test('that come and go between passes are not a change', () => {
    expect(changes({ id: 1 }, { id: 1 }, { id: 1, note: 'x' })).toEqual([])
    expect(changes({ id: null }, { id: null }, { id: 1 })).toEqual([])
  })

  test('are only named at the top of what changed', () => {
    const nested = { data: { user: { id: 1 } }, database: 1 }
    expect(changes({}, nested)).toMatchObject([{ name: '$.data' }, { name: '$.database' }])
    expect(changes({ items: [] }, { items: [{ id: 1 }] })).toMatchObject([{ name: '$.items[*]' }])
    expect(changes([1], nested)).toEqual([{ name: '$', before: 'object', after: 'array' }])
  })

  test('are not compared if a body is not JSON', () => {
    const json = passed({ responseBody: '{"id":1}' })
    expect(compareRuns(failed({ responseBody: '<h1>Error</h1>' }), [json, json])).toHaveLength(1)
    expect(compareRuns(failed({ responseBody: '{"id":1}' }), [passed(), passed()])).toHaveLength(1)
  })
})
