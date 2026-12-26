import { useRouter } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import * as z from 'zod'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { signUpWithEmail } from '@/lib/auth-client'
import { clearSessionQueries } from '@/queries/session'

const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100, 'Keep it under 100 characters'),
  email: z.string().trim().pipe(z.email('Enter a valid email')),
  password: z
    .string()
    .min(12, 'Use at least 12 characters')
    .max(128, 'Use 128 characters or fewer'),
})

type SignUpFormProps = {
  /** An in-app path to go to once the account exists. */
  redirectTo: string
}

export default function SignUpForm({ redirectTo }: SignUpFormProps) {
  const router = useRouter()

  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '' },
    validationLogic: formValidationLogic,
    validators: { onDynamic: signUpSchema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value: { name, email, password }, formApi }) => {
      try {
        await signUpWithEmail({ name: name.trim(), email: email.trim(), password })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't create your account."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      // Signing up also signs in.
      clearSessionQueries()
      await router.navigate({ href: redirectTo, replace: true })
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
          <FieldGroup className="gap-6">
            <form.AppField name="name">
              {(field) => <field.TextField label="Name" autoComplete="name" />}
            </form.AppField>
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  label="Email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              )}
            </form.AppField>
            <form.AppField name="password">
              {(field) => (
                <field.PasswordField
                  label="Password"
                  placeholder="At least 12 characters"
                  autoComplete="new-password"
                />
              )}
            </form.AppField>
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
            {/* Only the button is disabled while submitting: disabling a focused input drops its
                focus, so Enter would stop working after a failed attempt. */}
            {/* bg-clip-border: fill the transparent border so the button lines up with the inputs. */}
            <Button type="submit" disabled={isSubmitting} className="bg-clip-border">
              {isSubmitting ? 'Creating your account…' : 'Create account'}
            </Button>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}
