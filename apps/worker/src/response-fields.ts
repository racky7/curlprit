// Describes a JSON body by its field names and types, so runs can be compared without storing what an
// API returned. No I/O.
import type { JsonType, ResponseFields } from '@curlprit/db/evidence'

const MAX_FIELDS = 500
const MAX_DEPTH = 8
const MAX_NAME_LENGTH = 100

/** Null if the body isn't JSON. Fields nested deeper than 8 levels are left out. */
export function readResponseFields(body: string): ResponseFields | 'too_many' | null {
  let root: unknown
  try {
    root = JSON.parse(body)
  } catch {
    return null
  }

  const typesByPath = new Map<string, Set<JsonType>>()
  // A list of what's left, not recursion: an API could nest deep enough to overflow the stack.
  const waiting = [{ path: '$', value: root, depth: 0 }]
  for (const { path, value, depth } of waiting) {
    const types = typesByPath.get(path) ?? new Set()
    typesByPath.set(path, types.add(typeOf(value)))
    if (typesByPath.size > MAX_FIELDS) return 'too_many'
    if (depth === MAX_DEPTH || typeof value !== 'object' || value === null) continue

    if (Array.isArray(value)) {
      for (const item of value) waiting.push({ path: `${path}[*]`, value: item, depth: depth + 1 })
    } else {
      for (const [name, child] of Object.entries(value)) {
        // Postgres can't store NUL characters or half an emoji, which the cut can leave behind.
        const cleaned = name.slice(0, MAX_NAME_LENGTH).replaceAll('\0', '').toWellFormed()
        const step = /^[a-z_]\w*$/i.test(cleaned)
          ? `.${cleaned}`
          : `['${cleaned.replace(/['\\]/g, '\\$&')}']`
        waiting.push({ path: path + step, value: child, depth: depth + 1 })
      }
    }
  }
  return Object.fromEntries([...typesByPath].map(([path, types]) => [path, [...types].sort()]))
}

function typeOf(value: unknown): JsonType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  // JSON has no other types.
  return typeof value as 'boolean' | 'number' | 'object' | 'string'
}
