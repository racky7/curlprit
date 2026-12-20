import { describe, expect, test } from 'vite-plus/test'

import { isNavActive } from './nav'

describe('isNavActive', () => {
  const dashboard = { to: '/', activeFor: ['/checks'] } as const
  const settings = { to: '/settings' } as const

  test('the root item matches only the root, or its activeFor prefixes', () => {
    expect(isNavActive(dashboard, '/')).toBe(true)
    expect(isNavActive(dashboard, '/checks/new')).toBe(true)
    expect(isNavActive(dashboard, '/settings')).toBe(false)
  })

  test('other items match themselves and nested pages', () => {
    expect(isNavActive(settings, '/settings')).toBe(true)
    expect(isNavActive(settings, '/settings/alerts')).toBe(true)
    expect(isNavActive(settings, '/')).toBe(false)
  })

  test('a shared prefix is not a match', () => {
    expect(isNavActive(settings, '/settings-old')).toBe(false)
    expect(isNavActive(dashboard, '/checksum')).toBe(false)
  })
})
