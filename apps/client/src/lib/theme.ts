export type Theme = 'light' | 'dark' | 'system'

/** localStorage key. index.html reads it too, to set the class before first paint. */
export const THEME_STORAGE_KEY = 'curlprit-theme'

export function parseTheme(value: unknown): Theme {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function resolveTheme(theme: Theme, systemPrefersDark: boolean): 'light' | 'dark' {
  if (theme === 'system') return systemPrefersDark ? 'dark' : 'light'
  return theme
}
