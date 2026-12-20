import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type PasswordFieldProps = {
  label: React.ReactNode
  placeholder?: string
  disabled?: boolean
  autoComplete?: 'current-password' | 'new-password'
  id?: string
}

export function PasswordField({
  label,
  placeholder,
  disabled,
  autoComplete = 'current-password',
  id,
}: PasswordFieldProps) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const inputId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Input
        id={inputId}
        name={field.name}
        type="password"
        placeholder={placeholder}
        disabled={disabled}
        autoComplete={autoComplete}
        value={field.state.value}
        aria-invalid={invalid || undefined}
        onBlur={field.handleBlur}
        onChange={(event) => field.handleChange(event.target.value)}
      />
      <FieldErrorText />
    </Field>
  )
}
