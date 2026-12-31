// The shape and limits of a check. Postgres can't validate the JSON columns, so these schemas do.
// Keep this file free of database imports: the client uses it too, through `@curlprit/db/checks`.
import { jsonpath } from 'json-p3'
import * as z from 'zod'

export const CHECK_TYPES = ['http'] as const

export const CHECK_LIMITS = {
  nameLength: { max: 200 },
  /** 10 seconds to 24 hours. */
  intervalSeconds: { min: 10, max: 86_400 },
  timeoutMs: { min: 1_000, max: 30_000, default: 10_000 },
} as const

export const HTTP_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const
export type HttpMethod = (typeof HTTP_METHODS)[number]

const METHODS_WITH_BODY: readonly HttpMethod[] = ['POST', 'PUT', 'PATCH', 'DELETE']

export function methodAllowsBody(method: HttpMethod): boolean {
  return METHODS_WITH_BODY.includes(method)
}

const httpHeaderSchema = z.object({
  name: z.string().regex(/^[!#$%&'*+.^_`|~\w-]+$/, 'Enter a valid header name'),
  value: z.string().regex(/^[^\r\n\0]*$/, 'A header value must be a single line'),
})

const httpBodySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('json'),
    content: z.string().refine(isJson, 'Enter valid JSON'),
  }),
  z.object({ type: z.literal('raw'), content: z.string() }),
])

export const httpConfigSchema = z
  .object({
    method: z.enum(HTTP_METHODS),
    url: z.url({ protocol: /^https?$/, error: 'Enter a valid http or https URL' }),
    headers: z.array(httpHeaderSchema).default([]),
    body: httpBodySchema.nullable().default(null),
  })
  .refine(({ method, body }) => body === null || methodAllowsBody(method), {
    path: ['body'],
    error: "This method can't have a body",
  })

const STATUS_ERROR = 'Enter a status code from 100 to 599'

const statusAssertionSchema = z.object({
  source: z.literal('status'),
  operator: z.enum(['equals', 'not_equals']),
  value: z.int(STATUS_ERROR).min(100, STATUS_ERROR).max(599, STATUS_ERROR),
})

const jsonAssertionBase = {
  source: z.literal('json'),
  /** A JSON path into the response body, such as `$.data.id`. */
  path: z.string().refine(isJsonPath, 'Enter a valid JSON path, such as $.data.id'),
}

const jsonAssertionSchema = z.discriminatedUnion('operator', [
  z.object({
    ...jsonAssertionBase,
    operator: z.literal('equals'),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }),
  z.object({ ...jsonAssertionBase, operator: z.literal('contains'), value: z.string() }),
  z.object({
    ...jsonAssertionBase,
    operator: z.literal('matches'),
    value: z.string().refine(isRegex, 'Enter a valid regular expression'),
  }),
])

export const assertionSchema = z.discriminatedUnion('source', [
  statusAssertionSchema,
  jsonAssertionSchema,
])

const { nameLength, intervalSeconds, timeoutMs } = CHECK_LIMITS
const TIMEOUT_ERROR = `Enter a whole number from ${timeoutMs.min} to ${timeoutMs.max} milliseconds`

/** No defaults here: Zod applies them to optional fields too, so an edit would reset them. */
const commonFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name')
    .max(nameLength.max, `Use ${nameLength.max} characters or fewer`),
  /** Empty means the default expectation: a 2xx status within the timeout. */
  assertions: z.array(assertionSchema),
  intervalSeconds: z.int().min(intervalSeconds.min).max(intervalSeconds.max),
  timeoutMs: z
    .int(TIMEOUT_ERROR)
    .min(timeoutMs.min, TIMEOUT_ERROR)
    .max(timeoutMs.max, TIMEOUT_ERROR),
  isActive: z.boolean(),
}

const createFields = {
  ...commonFields,
  assertions: commonFields.assertions.default([]),
  timeoutMs: commonFields.timeoutMs.default(timeoutMs.default),
  isActive: commonFields.isActive.default(true),
}

/** Everything needed to create a check. A new check type adds a member to this union. */
export const createCheckSchema = z
  .discriminatedUnion('type', [
    z.object({ ...createFields, type: z.literal('http'), config: httpConfigSchema }),
  ])
  .refine((check) => check.timeoutMs <= check.intervalSeconds * 1000, {
    path: ['timeoutMs'],
    error: "The timeout can't be longer than the interval",
  })
  .refine(
    ({ config, assertions }) =>
      config.method !== 'HEAD' || assertions.every(({ source }) => source !== 'json'),
    { path: ['assertions'], error: 'HEAD responses have no body to assert on' },
  )

/**
 * The fields an edit may change; `config` and `assertions` are replaced whole. Rules that span
 * fields need the stored check too: merge the edit into it and validate with `createCheckSchema`.
 */
export const updateCheckSchema = z
  .strictObject({ ...commonFields, config: httpConfigSchema })
  .partial()
  .refine((edit) => Object.keys(edit).length > 0, {
    error: 'Send at least one field to change',
    // Unknown fields are already reported, and leave the edit looking empty.
    when: ({ issues }) => issues.length === 0,
  })

export type CheckType = (typeof CHECK_TYPES)[number]
export type HttpConfig = z.output<typeof httpConfigSchema>
export type CheckConfig = HttpConfig
export type Assertion = z.output<typeof assertionSchema>
/** How one assertion turned out for a run. */
export type AssertionResult = {
  /** A copy, because the check may be edited later. */
  assertion: Assertion
  passed: boolean
  /** The value found, as shortened JSON text, or null if there was none. */
  actual: string | null
  /** Why the assertion couldn't be compared, or null if it could. */
  error: string | null
}
/** Why a run didn't pass. The last three are Curlprit's fault; the rest blame the monitored API. */
export type RunErrorType =
  | 'assertion'
  | 'timeout'
  | 'blocked'
  | 'dns'
  | 'connection'
  | 'tls'
  | 'response_too_large'
  | 'invalid_response'
  | 'internal'
  | 'worker_lost'
  | 'never_started'
/** What a caller sends; fields with defaults are optional. */
export type CreateCheckInput = z.input<typeof createCheckSchema>
/** The fields to change; the rest keep their stored values. */
export type UpdateCheckInput = z.input<typeof updateCheckSchema>
/** What to store, with defaults applied. */
export type CreateCheck = z.output<typeof createCheckSchema>
export type UpdateCheck = z.output<typeof updateCheckSchema>

function isJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

function isJsonPath(path: string): boolean {
  try {
    jsonpath.compile(path)
    return true
  } catch {
    return false
  }
}

function isRegex(pattern: string): boolean {
  try {
    new RegExp(pattern)
    return true
  } catch {
    return false
  }
}
