import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'

import { useFieldContext } from './form-context'

type SwitchFieldProps = {
  label: React.ReactNode
  description?: React.ReactNode
  disabled?: boolean
  id?: string
}

export function SwitchField({ label, description, disabled, id }: SwitchFieldProps) {
  const field = useFieldContext<boolean>()
  const inputId = id ?? field.name

  return (
    <Field orientation="horizontal" data-disabled={disabled || undefined}>
      <FieldContent>
        <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
        {description && <FieldDescription>{description}</FieldDescription>}
      </FieldContent>
      <Switch
        id={inputId}
        name={field.name}
        checked={field.state.value}
        disabled={disabled}
        onBlur={field.handleBlur}
        onCheckedChange={(checked) => field.handleChange(checked)}
      />
    </Field>
  )
}
