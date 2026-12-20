import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type TextFieldProps = {
  label: React.ReactNode
  placeholder?: string
  disabled?: boolean
  autoFocus?: boolean
  maxLength?: number
  autoComplete?: string
  id?: string
  type?: 'text' | 'email' | 'url' | 'search' | 'tel'
}

export function TextField({
  label,
  placeholder,
  disabled,
  autoFocus,
  maxLength,
  autoComplete,
  id,
  type = 'text',
}: TextFieldProps) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const inputId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <Input
        id={inputId}
        name={field.name}
        type={type}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        maxLength={maxLength}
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
