import type { JsonType } from '@curlprit/db/evidence'

/** The types found at each path. The items of a list share a path, so one can have several types. */
export type ResponseFields = Record<string, JsonType[]>

/**
 * Lists the fields of a JSON body, or returns null if it isn't JSON. Paths look like those in assertions:
 * `$` is the whole body, and `[*]` is any item of a list. `{ "id": 5, "tags": ["a"] }` becomes
 * `{ "$": ["object"], "$.id": ["number"], "$.tags": ["array"], "$.tags[*]": ["string"] }`.
 */
export function readResponseFields(body: string): ResponseFields | null {
  try {
    const fields: ResponseFields = {}
    addFields(fields, '$', JSON.parse(body))
    return fields
  } catch {
    return null
  }
}

/** Adds the type of a value, then does the same for everything inside it. */
function addFields(fields: ResponseFields, path: string, value: unknown): void {
  const types = (fields[path] ??= [])
  const type = typeOf(value)
  if (!types.includes(type)) types.push(type)

  if (Array.isArray(value)) {
    for (const item of value) addFields(fields, `${path}[*]`, item)
  } else if (typeof value === 'object' && value !== null) {
    for (const [name, child] of Object.entries(value)) addFields(fields, `${path}.${name}`, child)
  }
}

function typeOf(value: unknown): JsonType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value as JsonType
}
