/** Structured JSON logging (NFR-5.1): one JSON object per line, with fields for correlation. */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type LogFields = Record<string, unknown>

export interface Logger {
  debug(message: string, fields?: LogFields): void
  info(message: string, fields?: LogFields): void
  warn(message: string, fields?: LogFields): void
  error(message: string, fields?: LogFields): void
  /** A logger that adds `fields` to every line, e.g. `{ runId }`. */
  child(fields: LogFields): Logger
}

function serialize(value: unknown): unknown {
  if (value instanceof Error)
    return { name: value.name, message: value.message, stack: value.stack }
  return value
}

export function createLogger(base: LogFields = {}): Logger {
  function write(level: LogLevel, message: string, fields: LogFields = {}): void {
    const entry: LogFields = { time: new Date().toISOString(), level, msg: message }
    for (const [key, value] of Object.entries({ ...base, ...fields })) entry[key] = serialize(value)
    const stream = level === 'error' || level === 'warn' ? process.stderr : process.stdout
    stream.write(`${JSON.stringify(entry)}\n`)
  }
  return {
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
    child: (fields) => createLogger({ ...base, ...fields }),
  }
}
