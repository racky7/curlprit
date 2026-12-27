import type { JsonType } from '@curlprit/db/evidence'

/** The types found at each path. The items of a list share a path, so one can have several types. */
export type ResponseFields = Record<string, JsonType[]>

/**
 * Lists the fields of a JSON body. `{ "id": 5, "tags": ["a"] }` becomes
 * `{ "$": ["object"], "$.id": ["number"], "$.tags": ["array"], "$.tags[*]": ["string"] }`.
 *
 * Null if the body isn't JSON.
 */
export function readResponseFields(body: string): ResponseFields | null {
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return null
  }

  const fields: ResponseFields = {}
  addFields(fields, '$', json)
  return fields
}

/** Adds the type of a value, then does the same for everything inside it. */
function addFields(fields: ResponseFields, path: string, value: unknown): void {
  const types = (fields[path] ??= [])
  const type = typeOf(value)
  if (!types.includes(type)) types.push(type)

  if (type === 'array') {
    for (const item of value as unknown[]) addFields(fields, `${path}[*]`, item)
  } else if (type === 'object') {
    for (const [name, child] of Object.entries(value as object)) {
      // Names with spaces or symbols are quoted: `$["order id"]`.
      const step = /^\w+$/.test(name) ? `.${name}` : `[${JSON.stringify(name)}]`
      addFields(fields, path + step, child)
    }
  }
}

function typeOf(value: unknown): JsonType {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  // JSON has no other types.
  return typeof value as 'boolean' | 'number' | 'object' | 'string'
}
