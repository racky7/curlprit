import type { MiddlewareHandler, TypedResponse } from 'hono'
import { validator } from 'hono/validator'
import type * as z from 'zod'

import { invalidInput, type InvalidInput } from './invalid-input'

type Validated<Target extends string, Schema extends z.ZodType> = {
  in: { [K in Target]: z.input<Schema> }
  out: { [K in Target]: z.output<Schema> }
}

/** Validates the JSON body, path params or query with Zod, and answers 400 with field-level issues. */
export function validate<Target extends 'json' | 'param' | 'query', Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  // Hono types a validator's input as its output, which would make the typed client require fields
  // that have defaults. The cast keeps the two apart.
  return validator(target, (value: unknown, c) => {
    const result = schema.safeParse(value)
    return result.success ? result.data : c.json(invalidInput(result.error), 400)
  }) as unknown as MiddlewareHandler<
    // oxlint-disable-next-line typescript/no-explicit-any -- accepts any app environment, like Hono's own validators
    any,
    string,
    Validated<Target, Schema>,
    TypedResponse<InvalidInput, 400, 'json'>
  >
}
