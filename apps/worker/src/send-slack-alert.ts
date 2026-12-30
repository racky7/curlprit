// Tells one Slack channel that an incident opened or recovered.
import { and, desc, eq, gte, lte } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import { postToSlack } from '@curlprit/notifications/slack'

import type { NotifySlackJob } from './queues'
import { openedText, recoveredText } from './slack-text'

const { check, checkRun, incident, slackChannel } = schema

/** Throws if Slack didn't take the message, so pg-boss tries again. Notifications shows the reason. */
export async function sendSlackAlert(
  db: Db,
  { channelId, incidentId, event }: NotifySlackJob,
  webOrigin: string,
): Promise<void> {
  const [found] = await db
    .select({ webhookUrl: slackChannel.webhookUrl, check, incident })
    .from(slackChannel)
    .innerJoin(check, eq(check.userId, slackChannel.userId))
    .innerJoin(incident, eq(incident.checkId, check.id))
    .where(and(eq(slackChannel.id, channelId), eq(incident.id, incidentId)))
  // The channel or the check was deleted in the meantime.
  if (!found) return

  let text: string
  if (event === 'opened') {
    // The newest of the failed runs that opened it, for the reason.
    const [failedRun] = await db
      .select({ errorMessage: checkRun.errorMessage, assertionResults: checkRun.assertionResults })
      .from(checkRun)
      .where(
        and(
          eq(checkRun.checkId, found.check.id),
          eq(checkRun.status, 'failed'),
          gte(checkRun.scheduledAt, found.incident.startedAt),
          lte(checkRun.scheduledAt, found.incident.openedAt),
        ),
      )
      .orderBy(desc(checkRun.scheduledAt))
      .limit(1)
    text = openedText(found.check, found.incident, failedRun, webOrigin)
  } else {
    text = recoveredText(found.check, found.incident, webOrigin)
  }

  try {
    await postToSlack(found.webhookUrl, text)
  } catch (error) {
    await db
      .update(slackChannel)
      .set({ lastError: (error as Error).message })
      .where(eq(slackChannel.id, channelId))
    throw error
  }
  await db.update(slackChannel).set({ lastError: null }).where(eq(slackChannel.id, channelId))
}
