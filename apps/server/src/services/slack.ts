import { and, desc, gt, ne, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'

import { schema, type Db } from '@curlprit/db'
import { decryptSecret, encryptSecret } from '@curlprit/db/secrets'
import {
  getChannel,
  getWorkspace,
  listChannels,
  postMessage,
  type SlackAccess,
  type SlackFailure,
} from '@curlprit/slack'

const { notification, slackConnection } = schema

export type SlackOptions = {
  secretsKey: Buffer
  /** Only tests change this. */
  apiUrl?: string
}

/** What the settings page shows, or null when Slack isn't connected. Never holds the token. */
export async function getSlackConnection(db: Db, { secretsKey }: SlackOptions) {
  const [connection] = await db.select().from(slackConnection)
  if (!connection) return null
  const { teamName, tokenHint, channelId, channelName, botTokenEncrypted, updatedAt } = connection

  const [lastAlert] = await db
    .select({ error: notification.error })
    .from(notification)
    // An older failure may be what the last change fixed.
    .where(and(ne(notification.status, 'pending'), gt(notification.createdAt, updatedAt)))
    .orderBy(desc(notification.createdAt))
    .limit(1)

  let needsToken = false
  try {
    decryptSecret(secretsKey, 'slack.bot_token', botTokenEncrypted)
  } catch {
    needsToken = true
  }
  return {
    teamName,
    tokenHint,
    channel: channelId && channelName ? { id: channelId, name: channelName } : null,
    lastError: lastAlert?.error ?? null,
    needsToken,
  }
}

/** Saves a token that works. The channel is kept only if it's in the same workspace. */
export async function connectSlack(
  db: Db,
  { secretsKey, apiUrl }: SlackOptions,
  token: string,
): Promise<void> {
  const access = { token, apiUrl }
  const workspace = orThrow(await getWorkspace(access))
  // A token without the right permissions would only fail later, on the channel list.
  orThrow(await listChannels(access, { maxPages: 1 }))

  const values = {
    botTokenEncrypted: encryptSecret(secretsKey, 'slack.bot_token', token),
    tokenHint: token.slice(-4),
    teamId: workspace.id,
    teamName: workspace.name,
  }
  const isSameTeam = sql`${slackConnection.teamId} = excluded.team_id`
  await db
    .insert(slackConnection)
    .values(values)
    .onConflictDoUpdate({
      target: slackConnection.id,
      set: {
        ...values,
        channelId: sql`case when ${isSameTeam} then ${slackConnection.channelId} end`,
        channelName: sql`case when ${isSameTeam} then ${slackConnection.channelName} end`,
      },
    })
}

export async function listSlackChannels(db: Db, options: SlackOptions) {
  const { access } = await readAccess(db, options)
  const { channels, hasMore } = orThrow(await listChannels(access))
  return { channels: channels.toSorted((a, b) => a.name.localeCompare(b.name)), hasMore }
}

export async function chooseSlackChannel(
  db: Db,
  options: SlackOptions,
  channelId: string,
): Promise<void> {
  const { access } = await readAccess(db, options)
  const { id, name } = orThrow(await getChannel(access, channelId))
  await db.update(slackConnection).set({ channelId: id, channelName: name })
}

export async function sendSlackTest(db: Db, options: SlackOptions): Promise<void> {
  const { access, channelId } = await readAccess(db, options)
  if (!channelId) throw new HTTPException(409, { message: 'Choose a channel first' })
  const text = 'Curlprit can post here. Incidents will show up in this channel.'
  orThrow(await postMessage(access, { channelId, text }))
}

export async function disconnectSlack(db: Db): Promise<void> {
  await db.delete(slackConnection)
}

async function readAccess(
  db: Db,
  { secretsKey, apiUrl }: SlackOptions,
): Promise<{ access: SlackAccess; channelId: string | null }> {
  const [connection] = await db.select().from(slackConnection)
  if (!connection) throw new HTTPException(409, { message: 'Connect Slack first' })
  const { botTokenEncrypted, channelId } = connection
  try {
    const token = decryptSecret(secretsKey, 'slack.bot_token', botTokenEncrypted)
    return { access: { token, apiUrl }, channelId }
  } catch {
    throw new HTTPException(409, { message: "The saved token can't be read. Paste it again" })
  }
}

/** Turns a problem with Slack into an answer that says what to do about it. */
function orThrow<T extends { ok: true }>(result: T | SlackFailure): T {
  if (result.ok) return result
  if (result.isTemporary) {
    throw new HTTPException(502, { message: "Couldn't reach Slack. Try again in a minute" })
  }
  throw new HTTPException(400, { message: explain(result.error) })
}

function explain(error: string): string {
  switch (error) {
    case 'invalid_auth':
    case 'not_authed':
    case 'token_revoked':
    case 'token_expired':
    case 'account_inactive':
      return "Slack doesn't accept this token. Copy it again"
    case 'missing_scope':
      return 'The Slack app is missing a permission. Create a new one from this page'
    case 'channel_not_found':
    case 'not_in_channel':
    case 'no_permission':
      return "Curlprit can't post there. Invite the bot, then try again"
    case 'is_archived':
      return 'This channel is archived'
    default:
      return `Slack answered with an error: ${error}`
  }
}
