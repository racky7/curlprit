import { describe, expect, test } from 'vite-plus/test'

import type { Assertion } from '@curlprit/db/checks'
import type { Evidence } from '@curlprit/db/evidence'

import { compareRuns, type FinishedRun } from './compare-runs'
import { readResponseFields } from './response-fields'

const DUE_AT = new Date('2026-01-01T10:00:00Z')

/** A run that got `body` back, as the worker saves it. */
function run(body: unknown, overrides: Partial<FinishedRun> = {}): FinishedRun {
  return {
    id: 'pass',
    scheduledAt: DUE_AT,
    errorType: null,
    errorMessage: null,
    responseStatus: 200,
    responseHeaders: {},
    responseFields: readResponseFields(typeof body === 'string' ? body : JSON.stringify(body)),
    assertionResults: [],
    ...overrides,
  }
}
const failed = (body: unknown, overrides: Partial<FinishedRun> = {}) =>
  run(body, { id: 'failed', errorType: 'assertion', errorMessage: 'It failed', ...overrides })
const withHeaders = (responseHeaders: Record<string, string>) => run('', { responseHeaders })

function find<K extends Evidence['kind']>(kind: K, failedRun: FinishedRun, passes: FinishedRun[]) {
  return compareRuns(failedRun, passes).find(
    (item): item is Extract<Evidence, { kind: K }> => item.kind === kind,
  )
}

describe('the outcome', () => {
  test('has the failure next to the newest pass', () => {
    const passes = [run({}, { id: 'newest' }), run({}, { id: 'older', responseStatus: 204 })]
    expect(compareRuns(failed({}, { responseStatus: 500 }), passes)).toEqual([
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
    expect(compareRuns(failed({ id: 1 }, { responseHeaders: { a: '1' } }), [])).toMatchObject([
      { kind: 'outcome', lastPass: null },
    ])
  })
})

describe('assertions', () => {
  const idIs = (value: number): Assertion => ({
    source: 'json',
    path: '$.id',
    operator: 'equals',
    value,
  })
  const failure = { assertion: idIs(5), passed: false, actual: '7', error: null }

  test('that failed have their value now and when the check last passed', () => {
    const now = failed({}, { assertionResults: [failure, { ...failure, passed: true }] })
    const before = run({}, { assertionResults: [{ ...failure, passed: true, actual: '5' }] })
    expect(find('assertions', now, [before])?.failed).toEqual([
      { assertion: idIs(5), actual: '7', error: null, previous: '5' },
    ])
  })

  test('that are new have no earlier value', () => {
    const before = run({}, { assertionResults: [{ ...failure, assertion: idIs(6) }] })
    const now = failed({}, { assertionResults: [failure] })
    expect(find('assertions', now, [before])?.failed).toMatchObject([{ previous: null }])
  })
})

describe('fields', () => {
  const changes = (now: unknown, ...passes: unknown[]) =>
    find(
      'fields',
      failed(now),
      passes.map((body) => run(body)),
    )

  test('are removed, added or have another type', () => {
    expect(changes({ userId: 1, name: null }, { id: 1, name: 'x' })).toEqual({
      kind: 'fields',
      isJson: true,
      removed: [{ path: '$.id', types: ['number'] }],
      added: [{ path: '$.userId', types: ['number'] }],
      retyped: [{ path: '$.name', before: ['string'], after: ['null'] }],
      omittedCount: 0,
    })
  })

  test('that come and go between passes are not a change', () => {
    const passes = [{ id: 1, note: 'x' }, { id: 1, note: null }, { id: 1 }]
    expect(changes({ id: 1 }, ...passes)).toBeUndefined()
    expect(changes({ id: 1, note: null }, ...passes)).toBeUndefined()
  })

  test('are only named at the top of what changed', () => {
    const nested = { data: { user: { id: 1, tags: ['a'] } } }
    expect(changes({ error: { code: 'x' } }, nested)).toMatchObject({
      removed: [{ path: '$.data' }],
      added: [{ path: '$.error' }],
    })
    // Inside something that became null, or a list, everything is gone as well.
    expect(changes({ data: null }, nested)).toMatchObject({
      removed: [],
      added: [],
      retyped: [{ path: '$.data', before: ['object'], after: ['null'] }],
    })
    expect(changes([{ code: 'x' }], nested)).toMatchObject({
      removed: [],
      added: [],
      retyped: [{ path: '$' }],
    })
  })

  test('with dots and brackets in their name have the right parent', () => {
    expect(changes({}, { 'a.b': { "c['d']": 1 } })).toMatchObject({
      removed: [{ path: "$['a.b']" }],
    })
    expect(changes({ 'a.b': {} }, { 'a.b': { "c['d']": 1 } })).toMatchObject({
      removed: [{ path: "$['a.b']['c[\\'d\\']']" }],
    })
  })

  test('of a list that is now empty are one change', () => {
    expect(changes({ items: [] }, { items: [{ id: 1, name: 'x' }] })).toMatchObject({
      removed: [{ path: '$.items[*]', types: ['object'] }],
      added: [],
      retyped: [],
    })
  })

  test('are gone if the body is no longer JSON', () => {
    expect(changes('<h1>Error</h1>', { id: 1 })).toMatchObject({ isJson: false, removed: [] })
    // It never was.
    expect(changes('<h1>Error</h1>', '<h1>Hi</h1>')).toBeUndefined()
  })

  test('are not compared if the body did not arrive, or there were too many', () => {
    const passes = [run({ id: 1 })]
    const timeout = failed('', { errorType: 'timeout' })
    expect(find('fields', timeout, passes)).toBeUndefined()
    expect(find('fields', failed({}, { responseFields: 'too_many' }), passes)).toBeUndefined()
    expect(
      find('fields', failed({}), [...passes, run({}, { responseFields: 'too_many' })]),
    ).toBeUndefined()
  })

  test('are cut to 20 of each', () => {
    const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`f${i}`, i]))
    const { removed, omittedCount } = changes({}, many) ?? {}
    expect(removed).toHaveLength(20)
    expect(omittedCount).toBe(5)
  })
})

describe('headers', () => {
  const changes = (now: Record<string, string>, ...passes: Record<string, string>[]) =>
    find('headers', failed('', { responseHeaders: now }), passes.map(withHeaders))

  test('are removed, added or changed', () => {
    const before = { 'x-version': '1', server: 'nginx' }
    expect(changes({ 'x-version': '2', 'retry-after': '30' }, before, before)).toEqual({
      kind: 'headers',
      removed: [{ name: 'server', value: 'nginx' }],
      added: [{ name: 'retry-after', value: '30' }],
      changed: [{ name: 'x-version', before: '1', after: '2' }],
      omittedCount: 0,
    })
  })

  test('that differ between passes, or are only sometimes there, are not a change', () => {
    const passes: Record<string, string>[] = [{ date: '10:00' }, { date: '10:01', age: '5' }]
    expect(changes({ date: '10:02' }, ...passes)).toBeUndefined()
    expect(changes({ date: '10:02', age: '9' }, ...passes)).toBeUndefined()
  })

  test('do not count as changed after a single pass, as nothing shows that they are stable', () => {
    expect(changes({ date: '10:01' }, { date: '10:00' })).toBeUndefined()
  })

  test('have long values cut', () => {
    expect(changes({ csp: 'x'.repeat(500) }, {})?.added[0]?.value).toBe(`${'x'.repeat(199)}…`)
  })

  test('are not compared without a response', () => {
    const noResponse = failed('', { errorType: 'dns', responseStatus: null, responseHeaders: null })
    expect(compareRuns(noResponse, [withHeaders({ server: 'nginx' })])).toHaveLength(1)
  })
})
