/**
 * Lists the fields of a JSON body with their types, or returns null if it isn't JSON. Paths look like those
 * in assertions: `$` is the whole body, and `[*]` is any item of a list. `{ "id": 5, "tags": ["a", null] }`
 * becomes `{ "$": "object", "$.id": "number", "$.tags": "array", "$.tags[*]": "null or string" }`.
 */
export function readResponseFields(body: string): Record<string, string> | null {
  const types: Record<string, Set<string>> = {}
  try {
    addTypes(types, '$', JSON.parse(body))
  } catch {
    return null
  }
  return Object.fromEntries(
    Object.entries(types).map(([path, found]) => [path, [...found].sort().join(' or ')]),
  )
}

/** Adds the type of a value, then does the same for everything inside it. */
function addTypes(types: Record<string, Set<string>>, path: string, value: unknown): void {
  const found = (types[path] ??= new Set())

  if (value === null) {
    found.add('null')
  } else if (Array.isArray(value)) {
    found.add('array')
    for (const item of value) addTypes(types, `${path}[*]`, item)
  } else if (typeof value === 'object') {
    found.add('object')
    for (const [name, child] of Object.entries(value)) addTypes(types, `${path}.${name}`, child)
  } else {
    found.add(typeof value)
  }
}
