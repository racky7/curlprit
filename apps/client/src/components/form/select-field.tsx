import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type SelectFieldProps = {
  label: React.ReactNode
  /** Keeps the label for screen readers only, e.g. in rows of repeated fields. */
  labelHidden?: boolean
  options: readonly { value: string; label: string }[]
  disabled?: boolean
  id?: string
  /** Applies to the trigger. */
  className?: string
}

export function SelectField({
  label,
  labelHidden,
  options,
  disabled,
  id,
  className,
}: SelectFieldProps) {
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const triggerId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={triggerId} className={labelHidden ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <Select
        items={options}
        value={field.state.value}
        disabled={disabled}
        onValueChange={(value) => {
          if (value !== null) field.handleChange(value)
        }}
      >
        <SelectTrigger
          id={triggerId}
          className={className}
          aria-invalid={invalid || undefined}
          onBlur={field.handleBlur}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align="start">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldErrorText />
    </Field>
  )
}
