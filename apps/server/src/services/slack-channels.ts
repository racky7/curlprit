import { and, asc, eq } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'

import { schema, type Db } from '@curlprit/db'
import {
  MAX_SLACK_CHANNELS,
  type CreateSlackChannel,
  type UpdateSlackChannel,
} from '@curlprit/db/slack'
import { postToSlack } from '@curlprit/notifications/slack'

const { slackChannel } = schema

const TEST_MESSAGE = 'This is a test message from Curlprit. Your alerts will show up here.'

/** What the client may see: everything but the webhook URL. */
const visibleFields = {
  id: slackChannel.id,
  name: slackChannel.name,
  lastError: slackChannel.lastError,
  createdAt: slackChannel.createdAt,
}

/** A user's channels, oldest first. */
export function listSlackChannels(db: Db, userId: string) {
  return db
    .select(visibleFields)
    .from(slackChannel)
    .where(eq(slackChannel.userId, userId))
    .orderBy(asc(slackChannel.createdAt))
}

export async function createSlackChannel(db: Db, userId: string, input: CreateSlackChannel) {
  const count = await db.$count(slackChannel, eq(slackChannel.userId, userId))
  if (count >= MAX_SLACK_CHANNELS) {
    throw new HTTPException(409, {
      message: `You can add up to ${MAX_SLACK_CHANNELS} Slack channels`,
    })
  }

  const [created] = await db
    .insert(slackChannel)
    .values({ ...input, userId })
    .returning(visibleFields)
  if (!created) throw new Error('Insert returned no Slack channel')
  return created
}

/** Undefined if there is no such channel, or it is someone else's. */
export async function updateSlackChannel(
  db: Db,
  userId: string,
  id: string,
  edit: UpdateSlackChannel,
) {
  const [updated] = await db
    .update(slackChannel)
    // The last error was about the old URL.
    .set(edit.webhookUrl ? { ...edit, lastError: null } : edit)
    .where(and(eq(slackChannel.id, id), eq(slackChannel.userId, userId)))
    .returning(visibleFields)
  return updated
}

/** Posts a test message to a URL that isn't saved yet. */
export async function testWebhookUrl(webhookUrl: string): Promise<void> {
  try {
    await postToSlack(webhookUrl, TEST_MESSAGE)
  } catch (error) {
    throw new HTTPException(400, { message: (error as Error).message })
  }
}

/**
 * Posts a test message to a saved channel, and keeps how it went as its latest error. Returns false if
 * there is no such channel, or it is someone else's.
 */
export async function testSlackChannel(db: Db, userId: string, id: string): Promise<boolean> {
  const [channel] = await db
    .select({ webhookUrl: slackChannel.webhookUrl })
    .from(slackChannel)
    .where(and(eq(slackChannel.id, id), eq(slackChannel.userId, userId)))
  if (!channel) return false

  let lastError: string | null = null
  try {
    await postToSlack(channel.webhookUrl, TEST_MESSAGE)
  } catch (error) {
    lastError = (error as Error).message
  }
  await db.update(slackChannel).set({ lastError }).where(eq(slackChannel.id, id))
  if (lastError) throw new HTTPException(502, { message: lastError })
  return true
}

/** Returns false if there was no such channel, or it is someone else's. */
export async function deleteSlackChannel(db: Db, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(slackChannel)
    .where(and(eq(slackChannel.id, id), eq(slackChannel.userId, userId)))
    .returning({ id: slackChannel.id })
  return deleted.length > 0
}
