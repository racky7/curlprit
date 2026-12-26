import { useMutation, useQuery } from '@tanstack/react-query'
import { Hash, Lock, RefreshCw } from 'lucide-react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { toast } from '@/components/ui/toast'
import {
  chooseSlackChannel,
  sendSlackTest,
  slackChannelsQueryOptions,
  type SlackConnection,
} from '@/queries/slack'

/** Rendering thousands of channels is slow, and nobody scrolls that far. Searching finds the rest. */
const MAX_SHOWN = 100

type Channel = { id: string; name: string; isPrivate?: boolean }

export default function SlackChannelForm({ saved }: { saved: SlackConnection['channel'] }) {
  const inputId = useId()
  const [selected, setSelected] = useState<Channel | null>(saved)
  const { data, error, isFetching, refetch } = useQuery(slackChannelsQueryOptions())

  const saving = useMutation({
    mutationFn: (channel: Channel) => chooseSlackChannel(channel.id),
    onSuccess: (_, { name }) => toast.add({ type: 'success', title: `Alerts go to #${name}` }),
  })
  const testing = useMutation({
    mutationFn: sendSlackTest,
    onSuccess: () => toast.add({ type: 'success', title: 'Test message sent' }),
  })
  const isBusy = saving.isPending || testing.isPending
  const isChanged = selected !== null && selected.id !== saved?.id
  const problem = saving.error ?? testing.error ?? error

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        testing.reset()
        if (selected && isChanged) saving.mutate(selected)
      }}
    >
      <Field data-invalid={problem ? true : undefined}>
        <FieldLabel htmlFor={inputId}>Channel</FieldLabel>
        <div className="flex gap-2">
          <div className="min-w-0 flex-1">
            <Combobox<Channel>
              items={data?.channels ?? []}
              limit={MAX_SHOWN}
              value={selected}
              disabled={isBusy}
              itemToStringLabel={({ name }) => name}
              isItemEqualToValue={(item, value) => item.id === value.id}
              onValueChange={(channel) => {
                saving.reset()
                testing.reset()
                setSelected(channel)
              }}
            >
              <ComboboxInput id={inputId} placeholder="Search channels…" />
              <ComboboxContent>
                <ComboboxEmpty>
                  {isFetching ? 'Loading channels…' : 'No channels found.'}
                </ComboboxEmpty>
                <ComboboxList>
                  {(channel: Channel) => (
                    <ComboboxItem key={channel.id} value={channel}>
                      {channel.isPrivate ? (
                        <Lock className="text-muted-foreground" aria-label="Private" />
                      ) : (
                        <Hash className="text-muted-foreground" aria-hidden />
                      )}
                      <span className="truncate">{channel.name}</span>
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Refresh channels"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw className={isFetching ? 'animate-spin' : undefined} aria-hidden />
          </Button>
        </div>
        <FieldDescription>
          To use a private channel, send <code>/invite @Curlprit</code> in it, then refresh.
          {data?.hasMore && ' Your workspace has more channels than Curlprit can list.'}
        </FieldDescription>
        {problem && <FieldError>{problem.message}</FieldError>}
      </Field>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!saved || isChanged || isBusy}
          onClick={() => {
            saving.reset()
            testing.mutate()
          }}
        >
          {testing.isPending ? 'Sending…' : 'Send test message'}
        </Button>
        <Button type="submit" disabled={!isChanged || isBusy}>
          {saving.isPending ? 'Saving…' : 'Save channel'}
        </Button>
      </div>
    </form>
  )
}
