import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { CircleAlert, CircleCheck, CircleDashed } from 'lucide-react'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { slackQueryOptions } from '@/queries/slack'

import LoadError from '../-components/load-error'
import SlackChannelForm from './-components/slack-channel-form'
import SlackConnectForm from './-components/slack-connect-form'
import SlackDisconnect from './-components/slack-disconnect'

export const Route = createFileRoute('/_authenticated/settings/integrations')({
  loader: ({ context }) => context.queryClient.fetchQuery(slackQueryOptions()),
  component: IntegrationsSettingsPage,
  pendingComponent: () => <Skeleton className="h-96 w-full" />,
  errorComponent: LoadError,
})

function IntegrationsSettingsPage() {
  const { data: slack } = useSuspenseQuery(slackQueryOptions())
  const [isReplacing, setIsReplacing] = useState(false)
  const problem = slack?.needsToken
    ? "The saved token can't be read, so no alerts are sent. Paste it again."
    : slack?.lastError && `The last alert failed: ${slack.lastError}`

  return (
    <Card className="gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h2>Slack</h2>
          <p className="text-muted-foreground wrap-anywhere">
            {slack
              ? `${slack.teamName} · token ••••${slack.tokenHint}`
              : 'Get a message when an incident opens, and a reply in its thread when it recovers.'}
          </p>
        </div>
        {slack &&
          (problem ? (
            <Badge className="bg-bad-bg text-bad">
              <CircleAlert aria-hidden />
              Needs attention
            </Badge>
          ) : slack.channel ? (
            <Badge className="bg-ok-bg text-ok">
              <CircleCheck aria-hidden />
              Connected
            </Badge>
          ) : (
            <Badge className="bg-warn-bg text-warn">
              <CircleDashed aria-hidden />
              Choose a channel
            </Badge>
          ))}
      </div>

      {problem && (
        <p role="alert" className="bg-bad-bg text-bad flex items-start gap-2 rounded-md px-3 py-2">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {problem}
        </p>
      )}

      {!slack || slack.needsToken || isReplacing ? (
        <SlackConnectForm
          onConnected={() => setIsReplacing(false)}
          onCancel={isReplacing ? () => setIsReplacing(false) : undefined}
        />
      ) : (
        <>
          {/* Starts over when the saved channel changes, such as after a move to another workspace. */}
          <SlackChannelForm key={slack.channel?.id} saved={slack.channel} />
          <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-5">
            <Button variant="outline" onClick={() => setIsReplacing(true)}>
              Replace token
            </Button>
            <SlackDisconnect />
          </div>
        </>
      )}
    </Card>
  )
}
