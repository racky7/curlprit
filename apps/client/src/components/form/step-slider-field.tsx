import { cn } from 'cn'
import { useId } from 'react'

import { Field, FieldTitle } from '@/components/ui/field'
import { Slider } from '@/components/ui/slider'

import { FieldErrorText } from './field-error-text'
import { useFieldContext } from './form-context'

type StepSliderFieldProps = {
  label: React.ReactNode
  /** Keeps the label for screen readers only, e.g. when a heading already says it. */
  labelHidden?: boolean
  /** In order. `label` is the short tick text; `description` is what screen readers say. */
  steps: readonly { value: number; label: string; description: string }[]
  disabled?: boolean
}

/** A slider over a fixed list of values, spaced evenly however far apart the values are. */
export function StepSliderField({ label, labelHidden, steps, disabled }: StepSliderFieldProps) {
  const labelId = useId()
  const field = useFieldContext<number>()
  const index = Math.max(
    0,
    steps.findIndex(({ value }) => value === field.state.value),
  )

  return (
    <Field data-disabled={disabled || undefined}>
      <FieldTitle id={labelId} className={labelHidden ? 'sr-only' : undefined}>
        {label}
      </FieldTitle>
      <div className="flex flex-col gap-2 pt-1.5">
        <div className="relative">
          {/* No fill: the stops are choices, not an amount. */}
          <Slider
            className="[&_[data-slot=slider-range]]:bg-transparent [&_[data-slot=slider-thumb]]:z-10 [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:bg-input/60"
            value={[index]}
            min={0}
            max={steps.length - 1}
            step={1}
            disabled={disabled}
            thumbProps={{
              'aria-labelledby': labelId,
              getAriaValueText: (_, value) => steps[value]?.description ?? '',
            }}
            onValueChange={(value) => {
              const step = steps[Array.isArray(value) ? value[0] : value]
              if (step) field.handleChange(step.value)
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 flex items-center justify-between"
          >
            {steps.map((step) => (
              <span key={step.value} className="flex w-4 justify-center">
                <span className="bg-muted-foreground size-1.5 rounded-full" />
              </span>
            ))}
          </div>
        </div>
        {/* Each tick is as wide as the thumb, so the text centres under the thumb's stops. */}
        <div aria-hidden className="flex justify-between font-mono text-xs">
          {steps.map((step, stepIndex) => (
            <span
              key={step.value}
              className={cn(
                'flex w-4 cursor-default justify-center whitespace-nowrap',
                stepIndex === index ? 'text-foreground font-medium' : 'text-muted-foreground',
              )}
              onClick={() => {
                if (!disabled) field.handleChange(step.value)
              }}
            >
              {step.label}
            </span>
          ))}
        </div>
      </div>
      <FieldErrorText />
    </Field>
  )
}
