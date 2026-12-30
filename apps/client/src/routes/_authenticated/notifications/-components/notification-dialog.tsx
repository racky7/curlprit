import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { useMutation } from '@tanstack/react-query'
import { CircleAlert, CircleCheck, Mail, Plus, Webhook } from 'lucide-react'
import { useState } from 'react'
import * as z from 'zod'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { toast } from '@/components/ui/toast'
import {
  createSlackChannel,
  testSlackChannel,
  testWebhookUrl,
  updateSlackChannel,
  type SlackChannel,
} from '@/queries/slack-channels'
import { createSlackChannelSchema, type CreateSlackChannel } from '@curlprit/db/slack'

import SlackIcon from './slack-icon'

const WEBHOOK_GUIDE_URL =
  'https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks'

const providers = [
  { value: 'slack', label: 'Slack', icon: SlackIcon, isReady: true },
  { value: 'email', label: 'Email', icon: Mail, isReady: false },
  { value: 'webhook', label: 'Webhook', icon: Webhook, isReady: false },
]

const webhookUrlSchema = createSlackChannelSchema.shape.webhookUrl
/** Left empty, the saved URL stays. */
const editSchema = createSlackChannelSchema.extend({
  webhookUrl: z.literal('').or(webhookUrlSchema),
})

type NotificationDialogProps = {
  /** The one to edit. Without it, the dialog adds a new one. */
  channel?: SlackChannel
  /** The button that opens it. */
  trigger: React.ReactElement
}

export default function NotificationDialog({ channel, trigger }: NotificationDialogProps) {
  const [open, setOpen] = useState(false)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        {/* Unmounted while closed, so it always opens fresh. */}
        <NotificationForm channel={channel} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

type NotificationFormProps = { channel?: SlackChannel; onSaved: () => void }

function NotificationForm({ channel, onSaved }: NotificationFormProps) {
  const schema: z.ZodType<CreateSlackChannel, CreateSlackChannel> = channel
    ? editSchema
    : createSlackChannelSchema

  const form = useAppForm({
    defaultValues: { name: channel?.name ?? '', webhookUrl: '' },
    validationLogic: formValidationLogic,
    validators: { onDynamic: schema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value, formApi }) => {
      const name = value.name.trim()
      const webhookUrl = value.webhookUrl.trim()
      try {
        if (channel)
          await updateSlackChannel(channel.id, webhookUrl ? { name, webhookUrl } : { name })
        else await createSlackChannel({ name, webhookUrl })
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't save the notification."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      onSaved()
      toast.add({
        type: 'success',
        title: channel ? 'Changes saved' : 'Notification added',
        description: name,
      })
    },
  })

  const test = useMutation({
    mutationFn: async () => {
      const { webhookUrl } = form.state.values
      if (channel && !webhookUrl.trim()) return testSlackChannel(channel.id)
      const result = webhookUrlSchema.safeParse(webhookUrl)
      if (!result.success) throw new Error(result.error.issues[0]?.message)
      return testWebhookUrl(result.data)
    },
  })

  return (
    <form
      noValidate
      className="contents"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        test.reset()
        // A leftover server error counts as invalid, and onSubmit doesn't run while invalid.
        form.setErrorMap({ onSubmit: undefined })
        void form.handleSubmit()
      }}
    >
      <DialogHeader>
        <DialogTitle>{channel ? 'Edit notification' : 'Add notification'}</DialogTitle>
        {!channel && <DialogDescription>Choose where to send your alerts.</DialogDescription>}
      </DialogHeader>
      {!channel && (
        <RadioGroup aria-label="Provider" value="slack" className="grid grid-cols-3 gap-2">
          {providers.map(({ value, label, icon: Icon, isReady }) => (
            <Radio.Root
              key={value}
              value={value}
              disabled={!isReady}
              className="border-border data-checked:border-primary data-checked:bg-muted focus-visible:ring-ring/50 flex h-24 cursor-default flex-col items-center justify-center gap-1.5 rounded-md border font-medium outline-none select-none focus-visible:ring-3 data-disabled:opacity-50"
            >
              <Icon className="size-5" aria-hidden />
              {label}
              {!isReady && (
                <span className="text-muted-foreground text-xs font-normal">Coming soon</span>
              )}
            </Radio.Root>
          ))}
        </RadioGroup>
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <fieldset
            disabled={isSubmitting || test.isPending}
            className="flex min-w-0 flex-col gap-5"
          >
            <form.AppField name="name">
              {(field) => (
                <field.TextField
                  label="Name"
                  placeholder="API alerts"
                  autoComplete="off"
                  maxLength={80}
                  autoFocus
                />
              )}
            </form.AppField>
            {/* A result only counts for the URL that was tested. */}
            <form.AppField name="webhookUrl" listeners={{ onChange: () => test.reset() }}>
              {(field) => (
                <field.TextField
                  label="Webhook URL"
                  type="url"
                  placeholder="https://hooks.slack.com/services/…"
                  description={
                    <>
                      {channel
                        ? "The saved URL isn't shown. Leave this empty to keep it."
                        : "Curlprit won't show it again."}{' '}
                      <a href={WEBHOOK_GUIDE_URL} target="_blank" rel="noreferrer">
                        See how to get one
                      </a>
                    </>
                  }
                  autoComplete="off"
                />
              )}
            </form.AppField>

            <form.Subscribe selector={(state) => state.errorMap.onSubmit}>
              {(submitError) => {
                const message = submitErrorMessage(submitError) ?? test.error?.message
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
            {test.isSuccess && (
              <p
                role="status"
                className="bg-ok-bg text-ok flex items-start gap-2 rounded-md px-3 py-2"
              >
                <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                Test message sent. Look for it in Slack.
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="sm:mr-auto"
                onClick={() => {
                  form.setErrorMap({ onSubmit: undefined })
                  test.mutate()
                }}
              >
                {test.isPending ? 'Sending…' : 'Send test'}
              </Button>
              <Button type="submit">
                {!channel && <Plus aria-hidden />}
                {isSubmitting ? 'Saving…' : channel ? 'Save changes' : 'Add notification'}
              </Button>
            </DialogFooter>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}
