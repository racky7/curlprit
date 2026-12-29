import { and, asc, eq } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'

import { schema, type Db } from '@curlprit/db'
import { MAX_SLACK_CHANNELS, postToSlack, type CreateSlackChannel } from '@curlprit/db/slack'

const { slackChannel } = schema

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

/** Posts a test message first, so only a URL that works is saved. */
export async function createSlackChannel(db: Db, userId: string, input: CreateSlackChannel) {
  const count = await db.$count(slackChannel, eq(slackChannel.userId, userId))
  if (count >= MAX_SLACK_CHANNELS) {
    throw new HTTPException(409, { message: `You can add up to ${MAX_SLACK_CHANNELS} channels` })
  }

  try {
    await postToSlack(
      input.webhookUrl,
      'Curlprit can post here. You will get a message when a check starts failing or recovers.',
    )
  } catch (error) {
    throw new HTTPException(400, { message: (error as Error).message })
  }

  const [created] = await db
    .insert(slackChannel)
    .values({ ...input, userId })
    .returning(visibleFields)
  if (!created) throw new Error('Insert returned no Slack channel')
  return created
}

/** Returns false if there was no such channel, or it is someone else's. */
export async function deleteSlackChannel(db: Db, userId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(slackChannel)
    .where(and(eq(slackChannel.id, id), eq(slackChannel.userId, userId)))
    .returning({ id: slackChannel.id })
  return deleted.length > 0
}
