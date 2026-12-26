import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { encryptSecret } from '@curlprit/db/secrets'
import { testDatabaseUrl } from '@curlprit/db/test-database'

import { sendNotification } from './send-notification'

const { check, checkRun, incident, notification, slackConnection } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

const secretsKey = randomBytes(32)

const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)

type Reply = { status?: number; body: object }
/** Slack's next answers. Once they run out, it accepts every message. */
let replies: Reply[]
let requests: { authorization?: string; body: Record<string, string> }[]
let server: Server
let apiUrl: string
let incidentId: string

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    requests.push({ authorization: request.headers.authorization, body })
    const accepted = { body: { ok: true, channel: body.channel, ts: `ts-${requests.length}` } }
    const { status = 200, body: answer }: Reply = replies.shift() ?? accepted
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

beforeEach(async () => {
  vi.clearAllMocks()
  replies = []
  requests = []
  await db.delete(slackConnection)
  await db.insert(slackConnection).values({
    botTokenEncrypted: encryptSecret(secretsKey, 'slack.bot_token', 'test-token'),
    tokenHint: 'oken',
    teamId: 'T1',
    teamName: 'Acme',
    channelId: 'C1',
    channelName: 'alerts',
  })
  await db.delete(check)
  const [createdCheck] = await db
    .insert(check)
    .values({
      name: 'Orders API',
      config: { method: 'GET', url: 'https://api.shop.com/orders', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  if (!createdCheck) throw new Error('Insert returned no check')
  const run = { checkId: createdCheck.id, status: 'failed' as const }
  await db.insert(checkRun).values([
    { ...run, scheduledAt: minute(0), errorMessage: 'first failure' },
    { ...run, scheduledAt: minute(1), errorMessage: 'second failure' },
    { ...run, scheduledAt: minute(3), errorMessage: 'later failure' },
  ])
  const [createdIncident] = await db
    .insert(incident)
    .values({
      checkId: createdCheck.id,
      startedAt: minute(0),
      openedAt: minute(2),
      recoveredAt: minute(4),
      resolvedAt: minute(5),
      resolvedReason: 'recovered',
    })
    .returning()
  if (!createdIncident) throw new Error('Insert returned no incident')
  incidentId = createdIncident.id
})
afterAll(async () => {
  await db.delete(slackConnection)
  await db.delete(check)
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  await close()
})

/** Saves a notification, `opened` before `recovered`. */
async function save(
  type: 'opened' | 'recovered',
  fields: Partial<typeof notification.$inferInsert> = {},
) {
  const createdAt = minute(type === 'opened' ? 2 : 5)
  const [created] = await db
    .insert(notification)
    .values({ incidentId, type, createdAt, ...fields })
    .returning()
  if (!created) throw new Error('Insert returned no notification')
  return created.id
}

const send = (id: string, isLastTry = false) =>
  sendNotification(db, id, {
    secretsKey,
    webOrigin: 'http://localhost:5190',
    isLastTry,
    logger,
    slackApiUrl: apiUrl,
  })

async function read(id: string) {
  const [found] = await db.select().from(notification).where(eq(notification.id, id))
  return found
}

const slackError = (error: string): Reply => ({ body: { ok: false, error } })

describe('an accepted message', () => {
  test('is saved as sent, with its place in Slack', async () => {
    const id = await save('opened')
    await send(id)
    expect(requests).toMatchObject([
      { authorization: 'Bearer test-token', body: { channel: 'C1', unfurl_links: 'false' } },
    ])
    expect(requests[0]?.body).not.toHaveProperty('thread_ts')
    // The newest failure when the incident opened.
    expect(requests[0]?.body.text).toContain('second failure')
    expect(await read(id)).toMatchObject({
      status: 'sent',
      sentAt: expect.any(Date),
      slackChannelId: 'C1',
      slackTs: 'ts-1',
      slackTeamId: 'T1',
    })
  })

  test('is never sent again', async () => {
    const id = await save('opened')
    await send(id)
    await send(id)
    expect(requests).toHaveLength(1)
  })
})

describe('a recovery', () => {
  const inThread = { channel: 'C-old', thread_ts: 'ts-old', reply_broadcast: 'true' }
  const inOldChannel = {
    status: 'sent' as const,
    sentAt: minute(2),
    slackChannelId: 'C-old',
    slackTs: 'ts-old',
    slackTeamId: 'T1',
  }

  test("replies in the opened message's thread and channel, and shows in the channel", async () => {
    await save('opened', inOldChannel)
    await send(await save('recovered'))
    expect(requests).toMatchObject([{ body: inThread }])
    expect(requests[0]?.body.text).toContain('Orders API recovered')
  })

  test('sends an opened message that is still waiting first', async () => {
    const opened = await save('opened')
    const recovered = await save('recovered')
    await send(recovered)
    expect(requests).toMatchObject([
      { body: { text: expect.stringContaining('is failing') } },
      { body: { text: expect.stringContaining('recovered'), thread_ts: 'ts-1' } },
    ])
    // The opened message's own job then has nothing left to do.
    await send(opened)
    expect(requests).toHaveLength(2)
  })

  test.each([
    ['was never sent', { status: 'failed' as const, error: 'HTTP 503' }],
    ['is in another workspace', { ...inOldChannel, slackTeamId: 'T-old' }],
  ])('is posted on its own if the opened message %s', async (_, opened) => {
    await save('opened', opened)
    await send(await save('recovered'))
    expect(requests).toMatchObject([{ body: { channel: 'C1' } }])
    expect(requests[0]?.body).not.toHaveProperty('thread_ts')
  })
})

describe('a problem', () => {
  test.each<[string, Reply]>([
    ['HTTP 503', { status: 503, body: {} }],
    ['HTTP 429', { status: 429, body: {} }],
    ['internal_error', slackError('internal_error')],
    ['No valid answer from Slack', { body: {} }],
  ])('that is temporary is tried again: %s', async (error, reply) => {
    const id = await save('opened')
    replies = [reply]
    await expect(send(id)).rejects.toThrow(`Slack: ${error}`)
    expect(await read(id)).toMatchObject({ status: 'pending', error: null })
    await send(id)
    expect(await read(id)).toMatchObject({ status: 'sent' })
  })

  test('that is temporary fails it on the last try, but not a later notification', async () => {
    const opened = await save('opened')
    const recovered = await save('recovered')
    replies = [slackError('service_unavailable')]
    await send(opened, true)
    expect(await read(opened)).toMatchObject({ status: 'failed', error: 'service_unavailable' })
    expect(await read(recovered)).toMatchObject({ status: 'pending' })
  })

  test('with the setup fails it at once, without logging the token', async () => {
    const id = await save('opened')
    replies = [slackError('not_in_channel')]
    await send(id)
    expect(await read(id)).toMatchObject({ status: 'failed', error: 'not_in_channel' })
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      { incidentId, type: 'opened', error: 'not_in_channel' },
      'slack notification failed',
    )
  })
})

describe('the connection', () => {
  test('is read for every try, so a retry uses a new token', async () => {
    const id = await save('opened')
    replies = [{ status: 503, body: {} }]
    await expect(send(id)).rejects.toThrow('Slack: HTTP 503')
    await db
      .update(slackConnection)
      .set({ botTokenEncrypted: encryptSecret(secretsKey, 'slack.bot_token', 'new-token') })
    await send(id)
    expect(requests.at(-1)?.authorization).toBe('Bearer new-token')
  })

  test.each([
    ["Slack isn't connected", () => db.delete(slackConnection)],
    [
      "The Slack token can't be read",
      () =>
        db.update(slackConnection).set({
          botTokenEncrypted: encryptSecret(randomBytes(32), 'slack.bot_token', 'test-token'),
        }),
    ],
  ])('fails the notification at once: %s', async (error, breakIt) => {
    const id = await save('opened')
    await breakIt()
    await send(id)
    expect(await read(id)).toMatchObject({ status: 'failed', error })
    expect(requests).toEqual([])
  })
})

test('a notification deleted with its check is ignored', async () => {
  await send(crypto.randomUUID())
  expect(requests).toEqual([])
})
