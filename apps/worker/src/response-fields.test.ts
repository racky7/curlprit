import { expect, test } from 'vite-plus/test'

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
    '$.items[*]': ['object', 'number'],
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

test('unusual names are quoted', () => {
  expect(Object.keys(read({ 'order id': 1, 'a.b': 1 }) ?? {})).toEqual([
    '$',
    '$["order id"]',
    '$["a.b"]',
  ])
})
