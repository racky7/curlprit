import { Field, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type TextareaFieldProps = {
  label: React.ReactNode
  /** Keeps the label for screen readers only. */
  labelHidden?: boolean
  placeholder?: string
  disabled?: boolean
  id?: string
  /** Applies to the textarea. */
  className?: string
}

export function TextareaField({
  label,
  labelHidden,
  placeholder,
  disabled,
  id,
  className,
}: TextareaFieldProps) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const inputId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={inputId} className={labelHidden ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <Textarea
        id={inputId}
        name={field.name}
        className={className}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        value={field.state.value}
        aria-invalid={invalid || undefined}
        onBlur={field.handleBlur}
        onChange={(event) => field.handleChange(event.target.value)}
      />
      <FieldErrorText />
    </Field>
  )
}
