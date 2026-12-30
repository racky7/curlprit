import { useMutation, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Bell, CircleAlert, Pencil, Plus, Trash2 } from 'lucide-react'

import { PageHeader } from '@/components/app-shell'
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
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { toast } from '@/components/ui/toast'
import {
  deleteSlackChannel,
  slackChannelsQueryOptions,
  type SlackChannel,
} from '@/queries/slack-channels'

import LoadError from '../-components/load-error'
import NotificationDialog from './-components/notification-dialog'
import SlackIcon from './-components/slack-icon'

export const Route = createFileRoute('/_authenticated/notifications/')({
  staticData: { crumb: 'Notifications' },
  // Fetched on every visit, as the worker may have saved a new error.
  loader: ({ context }) => context.queryClient.fetchQuery(slackChannelsQueryOptions()),
  component: NotificationsPage,
  pendingComponent: () => (
    <>
      <NotificationsHeader />
      <Skeleton className="h-64 w-full" />
    </>
  ),
  errorComponent: LoadError,
})

function NotificationsPage() {
  const { data: channels } = useSuspenseQuery(slackChannelsQueryOptions())

  return (
    <>
      <NotificationsHeader />
      {channels.length === 0 ? (
        <NoNotifications />
      ) : (
        <Card className="py-0">
          <ul className="divide-y">
            {channels.map((channel) => (
              <li key={channel.id} className="flex items-center justify-between gap-4 px-4.5 py-4">
                <div className="grid min-w-0 gap-1">
                  <p className="flex items-center gap-2.5 font-medium">
                    <SlackIcon className="size-4 shrink-0" />
                    <span className="wrap-anywhere">{channel.name}</span>
                  </p>
                  <p className="text-muted-foreground">Slack</p>
                  {channel.lastError && (
                    <p className="text-bad flex items-start gap-2">
                      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      The last message failed: {channel.lastError}
                    </p>
                  )}
                </div>
                <div className="text-muted-foreground flex shrink-0 gap-1">
                  <NotificationDialog
                    channel={channel}
                    trigger={
                      <Button variant="ghost" size="icon" aria-label={`Edit ${channel.name}`}>
                        <Pencil aria-hidden />
                      </Button>
                    }
                  />
                  <DeleteNotification channel={channel} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

function NotificationsHeader() {
  return (
    <PageHeader
      title="Notifications"
      description="Where Curlprit sends your alerts."
      actions={
        <NotificationDialog
          trigger={
            <Button>
              <Plus aria-hidden />
              Add notification
            </Button>
          }
        />
      }
    />
  )
}

function NoNotifications() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
        <Bell className="text-muted-foreground size-6" aria-hidden />
        <h2>No notifications yet</h2>
        <p className="text-muted-foreground max-w-sm">Add one to get your alerts in Slack.</p>
      </CardContent>
    </Card>
  )
}

function DeleteNotification({ channel }: { channel: SlackChannel }) {
  const deletion = useMutation({
    mutationFn: () => deleteSlackChannel(channel.id),
    onSuccess: () =>
      toast.add({ type: 'success', title: 'Notification deleted', description: channel.name }),
  })

  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (open) deletion.reset()
      }}
    >
      <AlertDialogTrigger
        render={
          <Button variant="ghost" size="icon" aria-label={`Delete ${channel.name}`}>
            <Trash2 aria-hidden />
          </Button>
        }
      />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this notification?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            “{channel.name}” gets no more alerts. The webhook itself stays in Slack until you delete
            it there.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {deletion.isError && (
          <p role="alert" className="text-bad">
            {deletion.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deletion.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={deletion.isPending}
            onClick={() => deletion.mutate()}
          >
            {deletion.isPending ? 'Deleting…' : 'Delete notification'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
