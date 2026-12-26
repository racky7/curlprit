import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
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
  const [visible, setVisible] = useState(false)
  const field = useFieldContext<string>()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  const inputId = id ?? field.name

  return (
    <Field data-invalid={invalid || undefined} data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <div className="relative">
        <Input
          id={inputId}
          className="pr-10"
          name={field.name}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete={autoComplete}
          value={field.state.value}
          aria-invalid={invalid || undefined}
          onBlur={field.handleBlur}
          onChange={(event) => field.handleChange(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground absolute top-1.5 right-1.5"
          disabled={disabled}
          aria-label={visible ? 'Hide password' : 'Show password'}
          // Keep focus in the input, so Enter submits the form instead of toggling again.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </Button>
      </div>
      <FieldErrorText />
    </Field>
  )
}
