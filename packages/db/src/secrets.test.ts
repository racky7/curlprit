import { randomBytes } from 'node:crypto'

import { describe, expect, test } from 'vite-plus/test'

import { decryptSecret, encryptSecret, secretsKeySchema } from './secrets'

const key = randomBytes(32)
const NAME = 'slack.bot_token'

describe('secrets', () => {
  test('are encrypted, and can be decrypted with the same key and name', () => {
    const encrypted = encryptSecret(key, NAME, 'hunter2 ✓')
    expect(encrypted).toMatch(/^v1\.[\w-]+\.[\w-]+$/)
    expect(encrypted).not.toContain('hunter2')
    expect(decryptSecret(key, NAME, encrypted)).toBe('hunter2 ✓')
  })

  test('look different every time', () => {
    expect(encryptSecret(key, NAME, 'hunter2')).not.toBe(encryptSecret(key, NAME, 'hunter2'))
  })

  test.each<[string, () => unknown]>([
    ['another key', () => decryptSecret(randomBytes(32), NAME, encryptSecret(key, NAME, 'x'))],
    [
      'another name',
      () => decryptSecret(key, NAME, encryptSecret(key, 'something.else' as typeof NAME, 'x')),
    ],
    [
      'a changed value',
      () => {
        const [version, nonce, data = ''] = encryptSecret(key, NAME, 'hunter2').split('.')
        const changed = (data.startsWith('A') ? 'B' : 'A') + data.slice(1)
        return decryptSecret(key, NAME, [version, nonce, changed].join('.'))
      },
    ],
    [
      'a shortened tag',
      () => {
        const [version, nonce, data = ''] = encryptSecret(key, NAME, 'hunter2').split('.')
        const short = Buffer.from(data, 'base64url').subarray(0, 4).toString('base64url')
        return decryptSecret(key, NAME, [version, nonce, short].join('.'))
      },
    ],
    ['an unknown format', () => decryptSecret(key, NAME, 'hunter2')],
  ])('cannot be decrypted with %s', (_, decrypt) => {
    expect(decrypt).toThrow("The secret can't be decrypted")
  })
})

describe('the key', () => {
  test('is 32 bytes in base64', () => {
    expect(secretsKeySchema.parse(key.toString('base64'))).toEqual(key)
  })

  test.each([undefined, '', 'replace-me', randomBytes(16).toString('base64')])(
    'is refused when it is %s',
    (value) => {
      expect(secretsKeySchema.safeParse(value).error?.issues).toMatchObject([
        { message: 'Must be 32 bytes in base64. Generate it with: openssl rand -base64 32' },
      ])
    },
  )
})
