import { useMutation } from '@tanstack/react-query'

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
import { toast } from '@/components/ui/toast'
import { disconnectSlack } from '@/queries/slack'

export default function SlackDisconnect() {
  const disconnection = useMutation({
    mutationFn: disconnectSlack,
    onSuccess: () => toast.add({ type: 'success', title: 'Slack disconnected' }),
  })

  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (open) disconnection.reset()
      }}
    >
      <AlertDialogTrigger render={<Button variant="destructive">Disconnect</Button>} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect Slack?</AlertDialogTitle>
          <AlertDialogDescription>
            Alerts stop, and Curlprit deletes the token. The app stays in your workspace until you
            remove it in Slack.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {disconnection.isError && (
          <p role="alert" className="text-bad">
            {disconnection.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={disconnection.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={disconnection.isPending}
            onClick={() => disconnection.mutate()}
          >
            {disconnection.isPending ? 'Disconnecting…' : 'Disconnect'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
