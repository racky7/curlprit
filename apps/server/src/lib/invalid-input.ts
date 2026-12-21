import type * as z from 'zod'

/** The body of every 400. `path` names the field, e.g. `config.url`, or is empty for the whole input. */
export type InvalidInput = { error: string; issues: { path: string; message: string }[] }

export function invalidInput(error: z.ZodError): InvalidInput {
  return {
    error: 'Invalid input',
    issues: error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
  }
}
