import { FieldError } from '@/components/ui/field'

import { useFieldContext } from './form-context'

/** The field's first error, once the field has been touched. */
export function FieldErrorText() {
  const field = useFieldContext()
  const { isTouched, isValid, errors } = field.state.meta
  if (!isTouched || isValid) return null

  return <FieldError errors={errors.map(toFieldError).slice(0, 1)} />
}

/** Zod (Standard Schema) issues carry a `message`; plain validators may return a string. */
function toFieldError(error: unknown): { message?: string } | undefined {
  if (typeof error === 'string') return { message: error }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error
    if (typeof message === 'string') return { message }
  }
  return undefined
}
