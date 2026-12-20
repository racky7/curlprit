/** The form-level message from `formApi.setErrorMap({ onSubmit: { form } })`, if any. */
export function submitErrorMessage(submitError: unknown): string | undefined {
  if (typeof submitError === 'string') return submitError
  if (typeof submitError === 'object' && submitError !== null && 'form' in submitError) {
    const { form } = submitError
    if (typeof form === 'string') return form
  }
  return undefined
}
