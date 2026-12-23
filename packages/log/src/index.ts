/** Structured JSON logging with pino (NFR-5.1): one JSON object per line, with fields for correlation. */
import pino, { type DestinationStream, type Logger } from 'pino'
import pretty from 'pino-pretty'

export type { Logger }

type LoggerOptions = {
  /** Defaults to `LOG_LEVEL`, or `info`. */
  level?: string
  /** Defaults to stdout, pretty-printed in development. */
  destination?: DestinationStream
}

const SENSITIVE_KEYS = [
  'authorization',
  'Authorization',
  'cookie',
  'Cookie',
  'set-cookie',
  'Set-Cookie',
  'password',
  'token',
  'apiKey',
]

// A safety net only: it matches exact keys at these depths, so callers still have to mask secrets
// elsewhere, such as inside bodies and URLs (NFR-3.2).
const REDACTED_PATHS = SENSITIVE_KEYS.flatMap((key) => [
  `["${key}"]`,
  `*["${key}"]`,
  `*.*["${key}"]`,
])

/**
 * Pino's own serializer copies every property of an error. On a database error those include row
 * and query values, which can be secrets, so this one only takes known fields. A cause can be a
 * failed query with the values in its message, so only its name and code are logged.
 */
function serializeError(value: unknown): unknown {
  if (!(value instanceof Error)) return value
  const { name, message, stack, cause } = value
  return {
    name,
    message,
    stack,
    code: errorCode(value),
    cause: cause instanceof Error ? { name: cause.name, code: errorCode(cause) } : undefined,
  }
}

function errorCode(error: Error): unknown {
  return 'code' in error ? error.code : undefined
}

function defaultDestination(): DestinationStream {
  // A synchronous stream, not a pino transport: those run in a worker thread.
  if (process.env.NODE_ENV === 'development') return pretty({ colorize: true, sync: true })
  return pino.destination({ sync: true })
}

/** A logger that adds `fields` to every line, e.g. `{ service: 'worker' }`. */
export function createLogger(
  fields: Record<string, unknown> = {},
  {
    level = process.env.LOG_LEVEL || 'info',
    destination = defaultDestination(),
  }: LoggerOptions = {},
): Logger {
  return pino(
    {
      level,
      base: fields,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      serializers: { err: serializeError },
      redact: REDACTED_PATHS,
    },
    destination,
  )
}
