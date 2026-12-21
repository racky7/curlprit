import { cn } from 'cn'

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type TextFieldProps = {
  label: React.ReactNode
  /** Keeps the label for screen readers only, e.g. in rows of repeated fields. */
  labelHidden?: boolean
  description?: React.ReactNode
  /** Shown inside the input after the value. Name it in the label too if it isn't obvious. */
  unit?: string
  placeholder?: string
  disabled?: boolean
  autoFocus?: boolean
  maxLength?: number
  autoComplete?: string
  id?: string
  type?: 'text' | 'email' | 'url' | 'search' | 'tel'
  inputMode?: 'numeric' | 'decimal'
  /** Applies to the input. */
  className?: string
}

export function TextField({
  label,
  labelHidden,
  description,
  unit,
  placeholder,
  disabled,
  autoFocus,
  maxLength,
  autoComplete,
  id,
  type = 'text',
  inputMode,
  className,
}: TextFieldProps) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const inputId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={inputId} className={labelHidden ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <div className="relative">
        <Input
          id={inputId}
          name={field.name}
          type={type}
          inputMode={inputMode}
          className={cn(unit && 'pr-18', className)}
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
        {unit && (
          <span
            aria-hidden
            className="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 flex items-center"
          >
            {unit}
          </span>
        )}
      </div>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldErrorText />
    </Field>
  )
}
