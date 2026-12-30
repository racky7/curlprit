import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'

import { formValidationLogic, submitErrorMessage, useAppForm } from '@/components/form'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import {
  createSlackChannel,
  deleteSlackChannel,
  slackChannelsQueryOptions,
  testSlackChannel,
  type SlackChannel,
} from '@/queries/slack-channels'
import { createSlackChannelSchema, MAX_SLACK_CHANNELS } from '@curlprit/db/slack'

import LoadError from '../-components/load-error'

const WEBHOOK_GUIDE_URL =
  'https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks'

export const Route = createFileRoute('/_authenticated/settings/integrations')({
  // Fetched on every visit, as the worker may have saved a new error.
  loader: ({ context }) => context.queryClient.fetchQuery(slackChannelsQueryOptions()),
  component: IntegrationsSettingsPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
})

function IntegrationsSettingsPage() {
  const { data: channels } = useSuspenseQuery(slackChannelsQueryOptions())

  return (
    <Card className="gap-0 divide-y py-0 *:p-6">
      <section className="flex flex-col gap-4">
        <div>
          <h2>Slack</h2>
          <p className="text-muted-foreground">
            Every channel gets a message when one of your checks starts failing, and when it
            recovers.
          </p>
        </div>
        {channels.length > 0 && (
          <ul className="divide-y rounded-md border">
            {channels.map((channel) => (
              <li
                key={channel.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere">{channel.name}</p>
                  {channel.lastError && (
                    <p className="text-bad flex items-start gap-2">
                      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      The last message failed: {channel.lastError}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <TestChannel channel={channel} />
                  <RemoveChannel channel={channel} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {channels.length < MAX_SLACK_CHANNELS ? (
        <AddChannelForm />
      ) : (
        <p className="text-muted-foreground">
          You can have up to {MAX_SLACK_CHANNELS} channels. Remove one to add another.
        </p>
      )}
    </Card>
  )
}

function AddChannelForm() {
  const form = useAppForm({
    defaultValues: { name: '', webhookUrl: '' },
    validationLogic: formValidationLogic,
    validators: { onDynamic: createSlackChannelSchema },
    canSubmitWhenInvalid: true,
    onSubmit: async ({ value, formApi }) => {
      try {
        await createSlackChannel(createSlackChannelSchema.parse(value))
      } catch (error) {
        const message = error instanceof Error ? error.message : "Couldn't add the channel."
        formApi.setErrorMap({ onSubmit: { form: message, fields: {} } })
        return
      }
      formApi.reset()
      toast.add({
        type: 'success',
        title: 'Channel added',
        description: 'Look for a test message in Slack',
      })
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
          <fieldset disabled={isSubmitting} className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-5 *:max-w-form">
              <form.AppField name="name">
                {(field) => (
                  <field.TextField
                    label="Name"
                    placeholder="#api-alerts"
                    description="Only for you, to tell your channels apart."
                    autoComplete="off"
                    maxLength={80}
                  />
                )}
              </form.AppField>
              <form.AppField name="webhookUrl">
                {(field) => (
                  <field.TextField
                    label="Webhook URL"
                    type="url"
                    placeholder="https://hooks.slack.com/services/…"
                    description={
                      <>
                        Slack creates one for the channel you pick.{' '}
                        <a href={WEBHOOK_GUIDE_URL} target="_blank" rel="noreferrer">
                          See how to get it
                        </a>
                        . Curlprit won't show it again.
                      </>
                    }
                    autoComplete="off"
                  />
                )}
              </form.AppField>
            </div>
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
            <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-3">
              <p className="text-muted-foreground">Adding it sends a test message.</p>
              <Button type="submit">{isSubmitting ? 'Adding…' : 'Add channel'}</Button>
            </div>
          </fieldset>
        )}
      </form.Subscribe>
    </form>
  )
}

function TestChannel({ channel }: { channel: SlackChannel }) {
  const test = useMutation({
    mutationFn: () => testSlackChannel(channel.id),
    onSuccess: () =>
      toast.add({
        type: 'success',
        title: 'Test message sent',
        description: `Look for it in ${channel.name}`,
      }),
    onError: (error) =>
      toast.add({
        type: 'error',
        title: "Couldn't send the test message",
        description: error.message,
      }),
  })

  return (
    <Button
      variant="outline"
      size="sm"
      aria-label={`Send test message to ${channel.name}`}
      disabled={test.isPending}
      onClick={() => test.mutate()}
    >
      {test.isPending ? 'Sending…' : 'Send test message'}
    </Button>
  )
}

function RemoveChannel({ channel }: { channel: SlackChannel }) {
  const removal = useMutation({
    mutationFn: () => deleteSlackChannel(channel.id),
    onSuccess: () =>
      toast.add({ type: 'success', title: 'Channel removed', description: channel.name }),
  })

  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (open) removal.reset()
      }}
    >
      <AlertDialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label={`Remove ${channel.name}`}>
            Remove
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this channel?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            “{channel.name}” gets no more alerts. The webhook itself stays in Slack until you delete
            it there.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {removal.isError && (
          <p role="alert" className="text-bad">
            {removal.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={removal.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={removal.isPending}
            onClick={() => removal.mutate()}
          >
            {removal.isPending ? 'Removing…' : 'Remove channel'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
