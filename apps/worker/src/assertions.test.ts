import { describe, expect, test } from 'vite-plus/test'

import type { Assertion } from '@curlprit/db/checks'

import { evaluateResponse } from './assertions'

type JsonAssertion = Extract<Assertion, { source: 'json' }>

const statusIs = (value: number): Assertion => ({ source: 'status', operator: 'equals', value })
const equals = (path: string, value: string | number | boolean | null): JsonAssertion => ({
  source: 'json',
  path,
  operator: 'equals',
  value,
})
const contains = (path: string, value: string): JsonAssertion => ({
  source: 'json',
  path,
  operator: 'contains',
  value,
})
const matches = (path: string, value: string): JsonAssertion => ({
  source: 'json',
  path,
  operator: 'matches',
  value,
})

/** Evaluates one assertion against a 200 response with this JSON body. */
function evaluate(assertion: Assertion, body: unknown) {
  const { passed, results } = evaluateResponse([assertion], {
    status: 200,
    body: JSON.stringify(body),
  })
  expect(results).toHaveLength(1)
  expect(results[0]).toMatchObject({ assertion, passed })
  return results[0]!
}

describe('without assertions', () => {
  test.each([
    [200, true],
    [204, true],
    [299, true],
    [199, false],
    [301, false],
    [404, false],
    [500, false],
  ])('status %s: passed is %s', (status, passed) => {
    expect(evaluateResponse([], { status, body: '' })).toEqual({ passed, results: [] })
  })
})

describe('status', () => {
  test.each([
    ['equals', 200, true],
    ['equals', 201, false],
    ['not_equals', 500, true],
    ['not_equals', 200, false],
  ] as const)('200 %s %s: passed is %s', (operator, value, passed) => {
    const assertion: Assertion = { source: 'status', operator, value }
    expect(evaluateResponse([assertion], { status: 200, body: 'not JSON' })).toEqual({
      passed,
      results: [{ assertion, passed, actual: '200', error: null }],
    })
  })
})

describe('json equals', () => {
  test.each(['ord_1', 5, false, null])('matches %s', (value) => {
    expect(evaluate(equals('$.id', value), { id: value })).toMatchObject({
      passed: true,
      actual: JSON.stringify(value),
      error: null,
    })
  })

  test.each([
    ['another value', 2, 1],
    ['text and a number', '1', 1],
    ['an object', { a: 1 }, 1],
  ])('fails for %s', (_name, found, expected) => {
    expect(evaluate(equals('$.id', expected), { id: found })).toMatchObject({
      passed: false,
      actual: JSON.stringify(found),
      error: null,
    })
  })
})

describe('json contains and matches', () => {
  test.each([
    [contains('$.id', 'ord'), true],
    [contains('$.id', 'ORD'), false],
    [matches('$.id', '^ord_\\d+$'), true],
    [matches('$.id', '^\\d+$'), false],
  ])('%o: passed is %s', (assertion, passed) => {
    expect(evaluate(assertion, { id: 'ord_1' })).toMatchObject({
      passed,
      actual: '"ord_1"',
      error: null,
    })
  })

  test.each([
    [42, 'a number'],
    [true, 'true or false'],
    [null, 'null'],
    [['ord'], 'a list'],
    [{ ord: 1 }, 'an object'],
  ])('%j is not text', (found, description) => {
    for (const assertion of [contains('$.id', 'ord'), matches('$.id', '.*')]) {
      expect(evaluate(assertion, { id: found })).toMatchObject({
        passed: false,
        actual: JSON.stringify(found),
        error: `Expected text, found ${description}`,
      })
    }
  })
})

describe('a path that matches several values', () => {
  const statuses = (...values: string[]) => ({ items: values.map((status) => ({ status })) })
  const allOk = equals('$.items[*].status', 'ok')

  test('passes when all of them pass', () => {
    expect(evaluate(allOk, statuses('ok', 'ok'))).toMatchObject({ passed: true, actual: '"ok"' })
  })

  test('fails when one fails, and shows that one', () => {
    expect(evaluate(allOk, statuses('ok', 'down', 'ok'))).toMatchObject({
      passed: false,
      actual: '"down"',
    })
  })

  test('fails when there are none', () => {
    expect(evaluate(allOk, statuses())).toMatchObject({
      passed: false,
      actual: null,
      error: 'Nothing found at $.items[*].status',
    })
  })
})

describe('responses that cannot be compared', () => {
  test.each(['', '<html></html>', '{"id":'])('body %j is not JSON', (body) => {
    expect(evaluateResponse([equals('$.id', 1)], { status: 200, body }).results).toMatchObject([
      { passed: false, actual: null, error: "The response body isn't valid JSON" },
    ])
  })

  test('the path finds nothing', () => {
    expect(evaluate(equals('$.data.id', null), { data: {} })).toMatchObject({
      passed: false,
      actual: null,
      error: 'Nothing found at $.data.id',
    })
  })

  test('the stored path is broken', () => {
    expect(evaluate(equals('$.data.', 1), { data: 1 })).toMatchObject({
      passed: false,
      actual: null,
      error: 'Invalid JSON path',
    })
  })

  test.each(['$', '$[0]', '$..id'])('a very deeply nested body fails for %s', (path) => {
    const body = '['.repeat(50_000) + ']'.repeat(50_000)
    // Bun and Node run out of stack at different depths, so the error differs. It must never throw.
    expect(evaluateResponse([equals(path, 1)], { status: 200, body }).passed).toBe(false)
  })
})

test('reports every assertion, even after one fails', () => {
  const { passed, results } = evaluateResponse(
    [statusIs(201), equals('$.id', 1), contains('$.name', 'x')],
    { status: 200, body: '{"id":1,"name":"abc"}' },
  )
  expect(passed).toBe(false)
  expect(results.map((result) => result.passed)).toEqual([false, true, false])
})

test('shortens a long value', () => {
  const { actual } = evaluate(equals('$', 1), { text: 'a'.repeat(1_000) })
  expect(actual).toHaveLength(200)
  expect(actual).toMatch(/^\{"text":"a+…$/)
})

test('never cuts a character in half', () => {
  // An emoji is two units long, so one of these offsets has to split an emoji, which Postgres refuses to store.
  for (const padding of ['', 'a']) {
    const { actual } = evaluate(equals('$', 1), { text: padding + '😀'.repeat(200) })
    expect(actual?.isWellFormed()).toBe(true)
  }
})
