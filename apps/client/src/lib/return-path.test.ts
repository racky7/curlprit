import { describe, expect, test } from 'vite-plus/test'

import { returnPath } from './return-path'

describe('returnPath', () => {
  test('returns the in-app path the visitor came from, search included', () => {
    expect(returnPath('/settings')).toBe('/settings')
    expect(returnPath('/checks/new?from=dashboard')).toBe('/checks/new?from=dashboard')
  })

  test('falls back to the dashboard without a usable path', () => {
    expect(returnPath(undefined)).toBe('/')
    expect(returnPath(null)).toBe('/')
    expect(returnPath('')).toBe('/')
    expect(returnPath(42)).toBe('/')
  })

  test('refuses paths that would leave the app', () => {
    expect(returnPath('https://evil.example')).toBe('/')
    expect(returnPath('//evil.example')).toBe('/')
    expect(returnPath('/\\evil.example')).toBe('/')
    expect(returnPath('settings')).toBe('/')
  })
})
