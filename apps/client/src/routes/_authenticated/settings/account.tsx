import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useId } from 'react'
import * as z from 'zod'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import { useTheme } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { toast } from '@/components/ui/toast'
import { updateUserName } from '@/lib/auth-client'
import { parseTheme } from '@/lib/theme'
import { SESSION_QUERY_KEY } from '@/queries/session'

const personalInfoSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100, 'Keep it under 100 characters'),
})

const themeChoices = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
] as const

export const Route = createFileRoute('/_authenticated/settings/account')({
  component: AccountSettingsPage,
})

function AccountSettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PersonalInfoForm />
      <Appearance />
    </div>
  )
}

function PersonalInfoForm() {
  const { user } = Route.useRouteContext().session
  const router = useRouter()
  const queryClient = useQueryClient()

  const form = useAppForm({
    defaultValues: { name: user.name },
    validationLogic: formValidationLogic,
    validators: { onDynamic: personalInfoSchema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value, formApi }) => {
      const name = value.name.trim()
      try {
        await updateUserName(name)
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't save your name."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      // The session in the route context holds the name the sidebar shows: reload it.
      await queryClient.invalidateQueries({ queryKey: SESSION_QUERY_KEY })
      await router.invalidate()
      formApi.reset({ name })
      toast.add({ type: 'success', title: 'Changes saved' })
    },
  })

  return (
    <form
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
              <section className="flex flex-col gap-6 *:max-w-form">
                <div>
                  <h2>Personal information</h2>
                  <p className="text-muted-foreground">Your name and sign-in email.</p>
                </div>
                <form.AppField name="name">
                  {(field) => <field.TextField label="Name" autoComplete="name" maxLength={100} />}
                </form.AppField>
                <Field data-disabled>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
                  <Input id="email" type="email" value={user.email} disabled readOnly />
                  <FieldDescription>Used to sign in. It can't be changed.</FieldDescription>
                </Field>
              </section>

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
                  <Button type="submit">{isSubmitting ? 'Saving…' : 'Save changes'}</Button>
                </div>
              </div>
            </Card>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}

/** Applies as soon as it's picked, like the theme submenu in the user menu. */
function Appearance() {
  const { theme, setTheme } = useTheme()
  const labelId = useId()

  return (
    <Card className="gap-4 p-6">
      <h2>Appearance</h2>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p id={labelId} className="font-medium">
            Theme
          </p>
          <p className="text-muted-foreground">Saved on this device. System follows your OS.</p>
        </div>
        {/* Same control as SegmentedField, outside a form. */}
        <RadioGroup
          aria-labelledby={labelId}
          value={theme}
          onValueChange={(value) => setTheme(parseTheme(value))}
          className="bg-muted flex rounded-md p-0.5"
        >
          {themeChoices.map((choice) => (
            <Radio.Root
              key={choice.value}
              value={choice.value}
              className="text-muted-foreground hover:text-foreground data-checked:bg-card data-checked:text-foreground dark:data-checked:bg-input/60 focus-visible:ring-ring/50 flex h-7 cursor-default items-center rounded-sm px-3 font-medium transition-colors outline-none select-none focus-visible:ring-3 data-checked:shadow-xs"
            >
              {choice.label}
            </Radio.Root>
          ))}
        </RadioGroup>
      </div>
    </Card>
  )
}
