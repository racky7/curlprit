// Encrypts the secrets kept in Postgres, so a copy of the database doesn't reveal them.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

import * as z from 'zod'

const ALGORITHM = 'aes-256-gcm'
const KEY_BYTES = 32
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_ERROR = 'Must be 32 bytes in base64. Generate it with: openssl rand -base64 32'

/** What a secret is for. It is bound to its name, so it can't be copied into another field. */
type SecretName = 'slack.bot_token'

/** Reads `SECRETS_KEY` from the environment. */
export const secretsKeySchema = z
  .base64(KEY_ERROR)
  .transform((value) => Buffer.from(value, 'base64'))
  .refine((key) => key.length === KEY_BYTES, KEY_ERROR)

/** Returns `v1.<nonce>.<ciphertext and tag>`. The version leaves room for another key or format. */
export function encryptSecret(key: Buffer, name: SecretName, secret: string): string {
  const nonce = randomBytes(NONCE_BYTES)
  const cipher = createCipheriv(ALGORITHM, key, nonce, { authTagLength: TAG_BYTES })
  cipher.setAAD(Buffer.from(name))
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final(), cipher.getAuthTag()])
  return `v1.${nonce.toString('base64url')}.${data.toString('base64url')}`
}

/** Throws if the key or name is wrong, or the value was changed. */
export function decryptSecret(key: Buffer, name: SecretName, encrypted: string): string {
  try {
    const [version, nonce = '', encoded = ''] = encrypted.split('.')
    if (version !== 'v1') throw new Error('Unknown format')
    const data = Buffer.from(encoded, 'base64url')
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(nonce, 'base64url'), {
      authTagLength: TAG_BYTES,
    })
    decipher.setAAD(Buffer.from(name))
    decipher.setAuthTag(data.subarray(-TAG_BYTES))
    return decipher.update(data.subarray(0, -TAG_BYTES), undefined, 'utf8') + decipher.final('utf8')
  } catch (cause) {
    throw new Error("The secret can't be decrypted", { cause })
  }
}
