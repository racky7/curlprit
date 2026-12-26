import { useNavigate, useRouter } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useRef } from 'react'

import { submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { formatInterval } from '@/lib/check-format'
import { createCheck, updateCheck, type Check } from '@/queries/checks'
import { HTTP_METHODS, methodAllowsBody } from '@curlprit/db/checks'

import { AssertionRows } from './assertion-rows'
import { checkFormOptions } from './check-form-options'
import { INTERVAL_STEPS, toCheckFormValues, toCreateCheckInput } from './check-form-values'
import { FormSection } from './form-section'
import { HeaderRows } from './header-rows'

const METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ value: method, label: method }))

const BODY_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'json', label: 'JSON' },
  { value: 'raw', label: 'Raw' },
]

/** Creates a check, or edits the one it is given. */
export default function CheckForm({ check }: { check?: Check }) {
  const navigate = useNavigate()
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)

  const form = useAppForm({
    ...checkFormOptions,
    defaultValues: check ? toCheckFormValues(check) : checkFormOptions.defaultValues,
    canSubmitWhenInvalid: true,
    // The button is at the end of a long form, so the error may be off screen.
    onSubmitInvalid: () => {
      requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
      })
    },
    onSubmit: async ({ value, formApi }) => {
      const { type, ...fields } = toCreateCheckInput(value)
      try {
        if (check) {
          // Without the type, which can't change after the check is created.
          const saved = await updateCheck(check.id, fields)
          formApi.reset(toCheckFormValues(saved))
          toast.add({ type: 'success', title: 'Changes saved', description: saved.name })
        } else {
          const created = await createCheck({ type, ...fields })
          toast.add({ type: 'success', title: 'Check created', description: created.name })
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't save the check."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      // An edit stays on the page, whose breadcrumb gets the check's name from the route's loader.
      await (check ? router.invalidate() : navigate({ to: '/' }))
    },
  })

  // The API allows intervals that aren't one of the steps.
  const interval = check?.intervalSeconds
  const intervalSteps =
    interval === undefined || INTERVAL_STEPS.some(({ value }) => value === interval)
      ? INTERVAL_STEPS
      : [
          ...INTERVAL_STEPS,
          // "45 seconds" → "45s"
          {
            value: interval,
            label: formatInterval(interval).replace(/ (\w).*/, '$1'),
            description: formatInterval(interval),
          },
        ].sort((a, b) => a.value - b.value)

  const [submitLabel, submittingLabel] = check
    ? ['Save changes', 'Saving…']
    : ['Create check', 'Creating…']

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        // A leftover server error counts as invalid, and onSubmit doesn't run while invalid.
        form.setErrorMap({ onSubmit: undefined })
        void form.handleSubmit()
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <fieldset disabled={isSubmitting} className="min-w-0">
            <Card className="gap-0 divide-y py-0 *:p-6">
              <div>
                <form.AppField name="isActive">
                  {(field) => (
                    <field.SwitchField
                      label="Active"
                      description="Curlprit runs this check on its schedule. Turn off to pause it."
                    />
                  )}
                </form.AppField>
              </div>

              <div className="flex flex-col gap-6 *:max-w-form">
                <form.AppField name="name">
                  {(field) => (
                    <field.TextField
                      label="Name"
                      placeholder="Get product catalog"
                      autoComplete="off"
                    />
                  )}
                </form.AppField>
                {/* Method and URL join into one request line. */}
                <div className="grid grid-cols-[7rem_minmax(0,1fr)]">
                  <form.AppField name="config.method">
                    {(field) => (
                      <field.SelectField
                        label="Method"
                        options={METHOD_OPTIONS}
                        className="bg-muted relative rounded-r-none border-r-0 font-mono font-medium focus-visible:z-10"
                      />
                    )}
                  </form.AppField>
                  <form.AppField name="config.url">
                    {(field) => (
                      <field.TextField
                        label="URL"
                        type="url"
                        placeholder="https://api.example.com/products"
                        autoComplete="off"
                        className="rounded-l-none font-mono"
                      />
                    )}
                  </form.AppField>
                </div>
              </div>

              <div className="*:max-w-form">
                <HeaderRows form={form} />
              </div>

              <form.Subscribe
                selector={({ values: { config } }) =>
                  methodAllowsBody(config.method) ? config.body.type : null
                }
              >
                {(bodyType) =>
                  bodyType && (
                    <div className="flex flex-col gap-3 *:max-w-form">
                      <form.AppField name="config.body.type">
                        {(field) => <field.SegmentedField label="Body" options={BODY_OPTIONS} />}
                      </form.AppField>
                      {bodyType !== 'none' && (
                        <form.AppField name="config.body.content">
                          {(field) => (
                            <field.TextareaField
                              label="Body content"
                              labelHidden
                              placeholder={bodyType === 'json' ? '{ "sku": "a1" }' : undefined}
                              className="min-h-32 font-mono"
                            />
                          )}
                        </form.AppField>
                      )}
                    </div>
                  )
                }
              </form.Subscribe>

              <div className="*:max-w-form">
                <AssertionRows form={form} />
              </div>

              <div className="*:max-w-form">
                <FormSection title="Frequency" description="How often Curlprit sends this request.">
                  <div className="flex flex-col gap-6">
                    <form.AppField name="intervalSeconds">
                      {(field) => (
                        <field.StepSliderField
                          label="Frequency"
                          labelHidden
                          steps={intervalSteps}
                        />
                      )}
                    </form.AppField>
                    <div className="max-w-48">
                      <form.AppField name="timeoutMs">
                        {(field) => (
                          <field.TextField
                            label="Response timeout threshold"
                            unit="ms"
                            inputMode="numeric"
                            autoComplete="off"
                            className="font-mono"
                          />
                        )}
                      </form.AppField>
                    </div>
                  </div>
                </FormSection>
              </div>

              <div className="flex flex-col gap-5">
                <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
                  {(submitError) => {
                    const message = submitErrorMessage(submitError)
                    return message ? (
                      <p
                        role="alert"
                        className="bg-bad-bg text-bad flex items-start gap-2 rounded-md px-3 py-2"
                      >
                        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                        {message}
                      </p>
                    ) : null
                  }}
                </form.Subscribe>
                <div className="flex justify-end">
                  <Button type="submit">{isSubmitting ? submittingLabel : submitLabel}</Button>
                </div>
              </div>
            </Card>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}
