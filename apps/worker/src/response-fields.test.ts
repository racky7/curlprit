import { describe, expect, test } from 'vite-plus/test'

import { readResponseFields } from './response-fields'

const read = (value: unknown) => readResponseFields(JSON.stringify(value))

test('holds the type at every path, without values', () => {
  const body = { id: 5, name: 'Secret', active: true, deletedAt: null, owner: { email: 'a@b.c' } }
  expect(read(body)).toEqual({
    $: ['object'],
    '$.id': ['number'],
    '$.name': ['string'],
    '$.active': ['boolean'],
    '$.deletedAt': ['null'],
    '$.owner': ['object'],
    '$.owner.email': ['string'],
  })
})

test('the items of a list share their paths', () => {
  expect(read({ items: [{ id: 1 }, { id: 'x', tag: null }, 3] })).toEqual({
    $: ['object'],
    '$.items': ['array'],
    '$.items[*]': ['number', 'object'],
    '$.items[*].id': ['number', 'string'],
    '$.items[*].tag': ['null'],
  })
})

test('an empty list has no items', () => {
  expect(read([])).toEqual({ $: ['array'] })
})

test.each([
  ['"text"', ['string']],
  ['null', ['null']],
])('a body can be a single value: %s', (body, types) => {
  expect(readResponseFields(body)).toEqual({ $: types })
})

test.each(['', '<html></html>', '{"a":'])('is null for a body that is not JSON: %o', (body) => {
  expect(readResponseFields(body)).toBeNull()
})

describe('names', () => {
  test('that are unusual are quoted', () => {
    expect(Object.keys(read({ 'content-type': 1, "it's": 1, '': 1, 'a\\b': 1 }) ?? {})).toEqual([
      '$',
      "$['content-type']",
      "$['it\\'s']",
      "$['']",
      "$['a\\\\b']",
    ])
  })

  test('like __proto__ are fields too', () => {
    expect(readResponseFields('{"__proto__":{"a":1}}')).toEqual({
      $: ['object'],
      '$.__proto__': ['object'],
      '$.__proto__.a': ['number'],
    })
  })

  test('hold only what Postgres can store, and are cut', () => {
    const [, nul, half, long] = Object.keys(
      readResponseFields(`{"a\\u0000b":1,"\\ud83d":1,"${'x'.repeat(150)}":1}`) ?? {},
    )
    expect(nul).toBe('$.ab')
    expect(half).toBe("$['\ufffd']")
    expect(long).toBe(`$.${'x'.repeat(100)}`)
  })
})

describe('limits', () => {
  test('500 fields are kept, and more are too many', () => {
    const fields = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`f${i}`, i]))
    // The root counts as one.
    expect(Object.keys(read(fields(499)) ?? {})).toHaveLength(500)
    expect(read(fields(500))).toBe('too_many')
  })

  test('nesting is followed for 8 levels', () => {
    const body = `${'{"a":'.repeat(12)}1${'}'.repeat(12)}`
    expect(Object.keys(readResponseFields(body) ?? {}).at(-1)).toBe(`$${'.a'.repeat(8)}`)
  })

  test('a very deep or long body does not break it', () => {
    expect(() => readResponseFields(`${'['.repeat(400_000)}${']'.repeat(400_000)}`)).not.toThrow()
    expect(readResponseFields(`[${'1,'.repeat(500_000)}1]`)).toEqual({
      $: ['array'],
      '$[*]': ['number'],
    })
  })
})
