import { CircleAlert, ExternalLink } from 'lucide-react'
import * as z from 'zod'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import { CREATE_SLACK_APP_URL } from '@/lib/slack-app'
import { connectSlack } from '@/queries/slack'

const tokenSchema = z.object({
  token: z
    .string()
    .trim()
    .startsWith('xoxb-', 'Paste the Bot User OAuth Token. It starts with xoxb-'),
})

type SlackConnectFormProps = {
  onConnected?: () => void
  /** Shows a Cancel button, for when there is a connection to go back to. */
  onCancel?: () => void
}

/** The three steps from no Slack app to a working token. */
export default function SlackConnectForm({ onConnected, onCancel }: SlackConnectFormProps) {
  const form = useAppForm({
    defaultValues: { token: '' },
    validationLogic: formValidationLogic,
    validators: { onDynamic: tokenSchema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value, formApi }) => {
      formApi.setErrorMap({ onSubmit: undefined })
      try {
        await connectSlack(value.token.trim())
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't connect Slack."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      onConnected?.()
    },
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <fieldset disabled={isSubmitting} className="flex flex-col gap-5">
            <ol className="flex list-decimal flex-col gap-5 pl-5">
              <li>
                <p>Create a Slack app. Its name and permissions are already filled in.</p>
                <Button
                  variant="outline"
                  className="mt-2"
                  nativeButton={false}
                  render={
                    <a href={CREATE_SLACK_APP_URL} target="_blank" rel="noreferrer">
                      Create Slack app
                      <ExternalLink aria-hidden />
                    </a>
                  }
                />
              </li>
              <li>
                In Slack, install the app to your workspace. Then open{' '}
                <strong className="font-medium">OAuth &amp; Permissions</strong> and copy the{' '}
                <strong className="font-medium">Bot User OAuth Token</strong>.
              </li>
              <li>
                <p className="mb-2">Paste the token here. It's stored encrypted.</p>
                <form.AppField name="token">
                  {(field) => (
                    <field.PasswordField
                      label="Bot token"
                      placeholder="xoxb-…"
                      autoComplete="off"
                      valueName="token"
                    />
                  )}
                </form.AppField>
              </li>
            </ol>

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
            <div className="flex justify-end gap-2">
              {onCancel && (
                <Button type="button" variant="outline" onClick={onCancel}>
                  Cancel
                </Button>
              )}
              <Button type="submit">{isSubmitting ? 'Connecting…' : 'Connect'}</Button>
            </div>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}
