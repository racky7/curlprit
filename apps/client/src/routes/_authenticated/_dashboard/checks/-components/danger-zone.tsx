import { useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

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
import { toast } from '@/components/ui/toast'
import { deleteCheck, type Check } from '@/queries/checks'

/** Actions on a check that can't be undone. */
export default function DangerZone({ check }: { check: Check }) {
  const navigate = useNavigate()
  const deletion = useMutation({
    mutationFn: () => deleteCheck(check.id),
    onSuccess: async () => {
      toast.add({ type: 'success', title: 'Check deleted', description: check.name })
      await navigate({ to: '/', replace: true })
    },
  })

  return (
    <Card className="ring-destructive/40 gap-4 p-6">
      <h2>Danger zone</h2>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-medium">Delete this check</p>
          <p className="text-muted-foreground">
            Curlprit stops monitoring it. This can't be undone.
          </p>
        </div>
        <AlertDialog
          onOpenChange={(open) => {
            if (open) deletion.reset()
          }}
        >
          <AlertDialogTrigger render={<Button variant="destructive">Delete check</Button>} />
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this check?</AlertDialogTitle>
              <AlertDialogDescription className="wrap-anywhere">
                “{check.name}” will be deleted for good.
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
                {deletion.isPending ? 'Deleting…' : 'Delete check'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Card>
  )
}
