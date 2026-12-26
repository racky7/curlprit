import { useRouter } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import * as z from 'zod'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { signInWithEmail } from '@/lib/auth-client'
import { clearSessionQueries } from '@/queries/session'

const signInSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

type SignInFormProps = {
  /** An in-app path to go to once signed in. */
  redirectTo: string
}

export default function SignInForm({ redirectTo }: SignInFormProps) {
  const router = useRouter()

  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validationLogic: formValidationLogic,
    validators: { onDynamic: signInSchema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value, formApi }) => {
      try {
        await signInWithEmail({ email: value.email.trim(), password: value.password })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't sign in. Try again."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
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
                <field.PasswordField label="Password" placeholder="Enter your password" />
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
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </FieldGroup>
        )}
      </form.Subscribe>
    </form>
  )
}
