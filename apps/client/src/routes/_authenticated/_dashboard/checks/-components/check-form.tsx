import { useNavigate } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useRef } from 'react'

import { submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { toast } from '@/components/ui/toast'
import { createCheck } from '@/queries/checks'
import { HTTP_METHODS, methodAllowsBody } from '@curlprit/db/checks'

import { AssertionRows } from './assertion-rows'
import { checkFormOptions } from './check-form-options'
import { INTERVAL_STEPS, toCreateCheckInput } from './check-form-values'
import { FormSection } from './form-section'
import { HeaderRows } from './header-rows'

const METHOD_OPTIONS = HTTP_METHODS.map((method) => ({ value: method, label: method }))

const BODY_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'json', label: 'JSON' },
  { value: 'raw', label: 'Raw' },
]

export default function CheckForm() {
  const navigate = useNavigate()
  const formRef = useRef<HTMLFormElement>(null)

  const form = useAppForm({
    ...checkFormOptions,
    canSubmitWhenInvalid: true,
    // The button is at the end of a long form, so the error may be off screen.
    onSubmitInvalid: () => {
      requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus()
      })
    },
    onSubmit: async ({ value, formApi }) => {
      formApi.setErrorMap({ onSubmit: undefined })
      try {
        const check = await createCheck(toCreateCheckInput(value))
        toast.add({ type: 'success', title: 'Check created', description: check.name })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't create the check."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      await navigate({ to: '/' })
    },
  })

  return (
    <form
      ref={formRef}
      noValidate
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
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

              <div className="flex flex-col gap-6">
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

              <div>
                <HeaderRows form={form} />
              </div>

              <form.Subscribe
                selector={({ values: { config } }) =>
                  methodAllowsBody(config.method) ? config.body.type : null
                }
              >
                {(bodyType) =>
                  bodyType && (
                    <div className="flex flex-col gap-3">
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

              <div>
                <AssertionRows form={form} />
              </div>

              <div>
                <FormSection title="Frequency" description="How often Curlprit sends this request.">
                  <div className="flex flex-col gap-6">
                    <form.AppField name="intervalSeconds">
                      {(field) => (
                        <field.StepSliderField
                          label="Frequency"
                          labelHidden
                          steps={INTERVAL_STEPS}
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
                  <Button type="submit">{isSubmitting ? 'Creating…' : 'Create check'}</Button>
                </div>
              </div>
            </Card>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}
