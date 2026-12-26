// Sends a saved notification to Slack and records what happened.
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import { decryptSecret } from '@curlprit/db/secrets'
import type { Logger } from '@curlprit/log'
import { postMessage } from '@curlprit/slack'

import { openedText, recoveredText } from './notification-text'

const { check, checkRun, incident, notification, slackConnection } = schema

type SendOptions = {
  secretsKey: Buffer
  webOrigin: string
  /** Gives up on a temporary problem instead of throwing. */
  isLastTry: boolean
  logger: Pick<Logger, 'info' | 'warn' | 'error'>
  /** Only tests change this. */
  slackApiUrl?: string
}

/**
 * Also sends the incident's earlier notifications that are still waiting, so a thread stays in order.
 * Throws on a temporary problem, for pg-boss to try again. Only one call may run at a time.
 */
export async function sendNotification(
  db: Db,
  notificationId: string,
  { secretsKey, webOrigin, isLastTry, logger, slackApiUrl }: SendOptions,
): Promise<void> {
  const [found] = await db
    .select({ incident, check: { name: check.name, config: check.config } })
    .from(notification)
    .innerJoin(incident, eq(incident.id, notification.incidentId))
    .innerJoin(check, eq(check.id, incident.checkId))
    .where(eq(notification.id, notificationId))
  // Deleted with its check.
  if (!found) return
  const { id: incidentId, checkId, startedAt, openedAt } = found.incident
  // Read every time, so a change in the settings applies right away, also to a retry.
  const slack = await readSlack(db, secretsKey)

  const notifications = await db
    .select()
    .from(notification)
    .where(eq(notification.incidentId, incidentId))
    .orderBy(asc(notification.createdAt))
  /** The opened message, once it's in Slack. Another workspace doesn't have it. */
  let thread = notifications.find(
    ({ type, status, slackTeamId }) =>
      type === 'opened' && status === 'sent' && slack.ok && slackTeamId === slack.teamId,
  )

  for (const { id, type, status } of notifications) {
    if (status === 'pending') {
      let text: string
      if (type === 'opened') {
        const [failedRun] = await db
          .select({
            errorType: checkRun.errorType,
            errorMessage: checkRun.errorMessage,
            assertionResults: checkRun.assertionResults,
          })
          .from(checkRun)
          .where(
            and(
              eq(checkRun.checkId, checkId),
              eq(checkRun.status, 'failed'),
              gte(checkRun.scheduledAt, startedAt),
              lte(checkRun.scheduledAt, openedAt),
            ),
          )
          .orderBy(desc(checkRun.scheduledAt))
          .limit(1)
        text = openedText(found.check, found.incident, failedRun, webOrigin)
      } else {
        text = recoveredText(found.check, found.incident, webOrigin)
      }

      const result = slack.ok
        ? await postMessage(
            { token: slack.token, apiUrl: slackApiUrl },
            {
              text,
              channelId: thread?.slackChannelId ?? slack.channelId,
              threadTs: thread?.slackTs,
            },
          )
        : slack
      if (result.ok) {
        const [sent] = await db
          .update(notification)
          .set({
            status: 'sent',
            sentAt: new Date(),
            slackChannelId: result.channelId,
            slackTs: result.ts,
            slackTeamId: slack.ok ? slack.teamId : null,
          })
          .where(eq(notification.id, id))
          .returning()
        if (type === 'opened') thread = sent
        logger.info({ incidentId, type }, 'slack notification sent')
      } else {
        const { error, isTemporary } = result
        if (isTemporary && !isLastTry) {
          logger.warn({ incidentId, type, error }, 'slack notification delayed')
          throw new Error(`Slack: ${error}`)
        }
        await db
          .update(notification)
          .set({ status: 'failed', error })
          .where(eq(notification.id, id))
        logger.error({ incidentId, type, error }, 'slack notification failed')
      }
    }
    // Later ones have a job, and tries, of their own.
    if (id === notificationId) return
  }
}

async function readSlack(db: Db, secretsKey: Buffer) {
  const [connection] = await db.select().from(slackConnection)
  if (!connection?.channelId) {
    return { ok: false as const, error: "Slack isn't connected", isTemporary: false }
  }
  const { botTokenEncrypted, teamId, channelId } = connection
  try {
    const token = decryptSecret(secretsKey, 'slack.bot_token', botTokenEncrypted)
    return { ok: true as const, token, teamId, channelId }
  } catch {
    return { ok: false as const, error: "The Slack token can't be read", isTemporary: false }
  }
}
