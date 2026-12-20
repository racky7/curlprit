import { describe, expect, test } from 'vite-plus/test'

import { submitErrorMessage } from './submit-error'

describe('submitErrorMessage', () => {
  test('reads a plain string or the form-level message', () => {
    expect(submitErrorMessage('Nope')).toBe('Nope')
    expect(submitErrorMessage({ form: 'Invalid email or password', fields: {} })).toBe(
      'Invalid email or password',
    )
  })

  test('ignores anything else', () => {
    expect(submitErrorMessage(undefined)).toBeUndefined()
    expect(submitErrorMessage({ fields: {} })).toBeUndefined()
    expect(submitErrorMessage({ form: 42 })).toBeUndefined()
  })
})
