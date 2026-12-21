import { afterEach, describe, expect, test, vi } from 'vite-plus/test'

import { testDatabaseUrl } from './test-database'

describe('testDatabaseUrl', () => {
  afterEach(() => vi.unstubAllEnvs())

  test('accepts a database that ends in _test', () => {
    vi.stubEnv('TEST_DATABASE_URL', 'postgres://localhost:5432/other_test')
    expect(testDatabaseUrl()).toBe('postgres://localhost:5432/other_test')
  })

  test.each(['curlprit', 'test', ''])('refuses the database "%s"', (name) => {
    vi.stubEnv('TEST_DATABASE_URL', `postgres://localhost:5432/${name}`)
    expect(() => testDatabaseUrl()).toThrow('must end in "_test"')
  })
})
