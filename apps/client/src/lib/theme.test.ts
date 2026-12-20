import { describe, expect, test } from 'vite-plus/test'

import { parseTheme, resolveTheme } from './theme'

describe('parseTheme', () => {
  test('keeps a stored light or dark choice', () => {
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('dark')).toBe('dark')
  })

  test('falls back to system for missing or unknown values', () => {
    expect(parseTheme(null)).toBe('system')
    expect(parseTheme('system')).toBe('system')
    expect(parseTheme('sepia')).toBe('system')
  })
})

describe('resolveTheme', () => {
  test('an explicit choice wins over the OS setting', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  test('system follows the OS setting', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })
})
