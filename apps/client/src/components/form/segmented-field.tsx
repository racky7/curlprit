import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { useId } from 'react'

import { Field, FieldTitle } from '@/components/ui/field'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type SegmentedFieldProps = {
  label: React.ReactNode
  options: readonly { value: string; label: string }[]
}

/** One choice from a few short options, all visible. The label sits on the same line. */
export function SegmentedField({ label, options }: SegmentedFieldProps) {
  const labelId = useId()
  const field = useFieldContext<string>()

  return (
    <Field>
      <div className="flex min-h-8 items-center justify-between gap-4">
        <FieldTitle id={labelId}>{label}</FieldTitle>
        <RadioGroup
          aria-labelledby={labelId}
          value={field.state.value}
          onValueChange={(value) => field.handleChange(value)}
          className="bg-muted flex rounded-md p-0.5"
        >
          {options.map((option) => (
            <Radio.Root
              key={option.value}
              value={option.value}
              className="text-muted-foreground hover:text-foreground data-checked:bg-card data-checked:text-foreground dark:data-checked:bg-input/60 focus-visible:ring-ring/50 flex h-7 cursor-default items-center rounded-sm px-3 font-medium transition-colors outline-none select-none focus-visible:ring-3 data-checked:shadow-xs"
            >
              {option.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
      <FieldErrorText />
    </Field>
  )
}
