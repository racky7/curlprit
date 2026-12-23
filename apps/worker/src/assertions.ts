// Decides whether a response is what its check expects. No I/O, and nothing an API returns can make
// it throw: unexpected data is a failed assertion.
import { jsonpath, type JSONValue } from 'json-p3'

import type { Assertion, AssertionResult } from '@curlprit/db/checks'

type JsonAssertion = Extract<Assertion, { source: 'json' }>
type Outcome = Omit<AssertionResult, 'assertion'>
type Response = { status: number; body: string }

const MAX_ACTUAL_LENGTH = 200

/** Evaluates every assertion. Without any, a 2xx status passes. */
export function evaluateResponse(
  assertions: Assertion[],
  { status, body }: Response,
): { passed: boolean; results: AssertionResult[] } {
  if (assertions.length === 0) return { passed: status >= 200 && status <= 299, results: [] }

  // Parsed at most once, and not at all for status assertions alone.
  let json: { value: JSONValue } | null | undefined
  const results = assertions.map((assertion): AssertionResult => {
    if (assertion.source === 'status') {
      const isEqual = status === assertion.value
      const passed = assertion.operator === 'equals' ? isEqual : !isEqual
      return { assertion, passed, actual: String(status), error: null }
    }
    if (json === undefined) json = parseJson(body)
    const outcome = json
      ? evaluateJson(assertion, json.value)
      : failure("The response body isn't valid JSON")
    return { assertion, ...outcome }
  })
  return { passed: results.every(({ passed }) => passed), results }
}

/** A path can match several values: all of them must pass, and the first that doesn't is reported. */
function evaluateJson(assertion: JsonAssertion, body: JSONValue): Outcome {
  const { path } = assertion
  let query: ReturnType<typeof jsonpath.compile>
  try {
    query = jsonpath.compile(path)
  } catch {
    return failure('Invalid JSON path')
  }

  try {
    const outcomes = query.findAll(body).map((value) => compare(assertion, value))
    const failed = outcomes.find(({ passed }) => !passed)
    return failed ?? outcomes[0] ?? failure(`Nothing found at ${path}`)
  } catch {
    // A very deeply nested body overflows the stack.
    return failure(`Couldn't read the response at ${path}`)
  }
}

function compare(assertion: JsonAssertion, value: JSONValue): Outcome {
  const actual = shorten(JSON.stringify(value))
  if (assertion.operator === 'equals') {
    return { passed: value === assertion.value, actual, error: null }
  }
  if (typeof value !== 'string') {
    return { passed: false, actual, error: `Expected text, found ${describeType(value)}` }
  }
  const passed =
    assertion.operator === 'contains'
      ? value.includes(assertion.value)
      : new RegExp(assertion.value).test(value)
  return { passed, actual, error: null }
}

function failure(error: string): Outcome {
  return { passed: false, actual: null, error }
}

/** Wrapped in an object, because `null` is valid JSON. */
function parseJson(text: string): { value: JSONValue } | null {
  try {
    return { value: JSON.parse(text) }
  } catch {
    return null
  }
}

function shorten(text: string): string {
  if (text.length <= MAX_ACTUAL_LENGTH) return text
  // The cut can split an emoji, and Postgres refuses to store half of one.
  return `${text.slice(0, MAX_ACTUAL_LENGTH - 1).toWellFormed()}…`
}

function describeType(value: Exclude<JSONValue, string>): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'a list'
  if (typeof value === 'number') return 'a number'
  if (typeof value === 'boolean') return 'true or false'
  return 'an object'
}
