import {
  CHECK_LIMITS,
  createCheckSchema,
  methodAllowsBody,
  type Assertion,
  type CreateCheck,
  type CreateCheckInput,
  type HttpMethod,
} from '@curlprit/db/checks'

export type AssertionValues = {
  source: Assertion['source']
  /** `not_equals` is offered for a status only, `contains` and `matches` for JSON only. */
  operator: Assertion['operator']
  /** Used by JSON assertions only. */
  path: string
  value: string
}

/**
 * What the inputs hold: numbers as typed text, and a body that survives switching method. Nested
 * like the API's input, so an issue's path there also names the field here.
 */
export type CheckFormValues = {
  name: string
  config: {
    method: HttpMethod
    url: string
    headers: { name: string; value: string }[]
    body: { type: 'none' | 'json' | 'raw'; content: string }
  }
  assertions: AssertionValues[]
  intervalSeconds: number
  timeoutMs: string
  isActive: boolean
}

export const INTERVAL_STEPS = [
  { value: 30, label: '30s', description: '30 seconds' },
  { value: 60, label: '1m', description: '1 minute' },
  { value: 300, label: '5m', description: '5 minutes' },
  { value: 900, label: '15m', description: '15 minutes' },
  { value: 1_800, label: '30m', description: '30 minutes' },
  { value: 3_600, label: '1h', description: '1 hour' },
]

export const checkFormDefaults: CheckFormValues = {
  name: '',
  config: { method: 'GET', url: '', headers: [], body: { type: 'none', content: '' } },
  assertions: [],
  intervalSeconds: 60,
  timeoutMs: String(CHECK_LIMITS.timeoutMs.default),
  isActive: true,
}

/** The reverse of `toCreateCheckInput`: an unchanged form saves the same check. */
export function toCheckFormValues(check: CreateCheck): CheckFormValues {
  const { method, url, headers, body } = check.config
  return {
    name: check.name,
    config: { method, url, headers, body: body ?? { type: 'none', content: '' } },
    assertions: check.assertions.map(toAssertionValues),
    intervalSeconds: check.intervalSeconds,
    timeoutMs: String(check.timeoutMs),
    isActive: check.isActive,
  }
}

/** Converts without validating: the result may still break the rules in `createCheckSchema`. */
export function toCreateCheckInput(values: CheckFormValues) {
  const { method, url, headers, body } = values.config
  return {
    name: values.name,
    type: 'http',
    config: {
      method,
      url: url.trim(),
      headers,
      body:
        body.type === 'none' || !methodAllowsBody(method)
          ? null
          : { type: body.type, content: body.content },
    },
    assertions: values.assertions.map(toAssertion),
    intervalSeconds: values.intervalSeconds,
    timeoutMs: toNumber(values.timeoutMs),
    isActive: values.isActive,
  } satisfies CreateCheckInput
}

/** Checks the form against the API's own schema. Returns the first error for each field. */
export function validateCheckForm(
  values: CheckFormValues,
): { fields: Record<string, string> } | undefined {
  const result = createCheckSchema.safeParse(toCreateCheckInput(values))
  if (result.success) return undefined

  const fields: Record<string, string> = {}
  for (const { path, message } of result.error.issues) {
    fields[toFieldName(path)] ??= message
  }
  return { fields }
}

function toAssertion({ source, operator, path, value }: AssertionValues): Assertion {
  if (source === 'status') {
    return {
      source,
      operator: operator === 'not_equals' ? 'not_equals' : 'equals',
      value: toNumber(value),
    }
  }
  if (operator === 'contains' || operator === 'matches') return { source, operator, path, value }
  return { source, operator: 'equals', path, value: toJsonScalar(value) }
}

function toAssertionValues(assertion: Assertion): AssertionValues {
  const { source, operator, value } = assertion
  if (source === 'status') return { source, operator, path: '', value: String(value) }
  // Text is quoted only if it would be read back as something else, such as the text "42".
  const isPlainText =
    typeof value === 'string' && (operator !== 'equals' || toJsonScalar(value) === value)
  return {
    source,
    operator,
    path: assertion.path,
    value: isPlainText ? value : JSON.stringify(value),
  }
}

/** NaN for blank text, which `Number` would turn into 0. */
function toNumber(text: string): number {
  return text.trim() === '' ? Number.NaN : Number(text)
}

/** Reads `42`, `true`, `null` and `"42"` as JSON. Anything else is the text itself. */
function toJsonScalar(text: string): string | number | boolean | null {
  try {
    const parsed: unknown = JSON.parse(text)
    if (
      parsed === null ||
      typeof parsed === 'string' ||
      typeof parsed === 'number' ||
      typeof parsed === 'boolean'
    ) {
      return parsed
    }
  } catch {
    // Not JSON, so plain text.
  }
  return text
}

/** `['config', 'headers', 0, 'name']` → `config.headers[0].name`, as TanStack Form names fields. */
function toFieldName(path: readonly PropertyKey[]): string {
  return path.reduce<string>((name, key) => {
    if (typeof key === 'number') return `${name}[${key}]`
    return name ? `${name}.${String(key)}` : String(key)
  }, '')
}
