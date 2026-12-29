import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'

import { createDb, schema } from '@curlprit/db'
import { insertTestUser, testDatabaseUrl } from '@curlprit/db/test-database'

import type { NotifySlackJob } from './queues'
import { sendSlackAlert } from './send-slack-alert'

const { check, checkRun, incident, slackChannel } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 2 })

const WEB_ORIGIN = 'https://curlprit.example.com'
const WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/secret'
const START = new Date('2026-01-01T10:00:00Z')
const minute = (minutes: number) => new Date(START.getTime() + minutes * 60_000)

/** Stands in for Slack. */
const slack = vi.fn(async (_url: string, _init: RequestInit) => new Response('ok'))
const sentText = () => JSON.parse(slack.mock.calls[0]?.[1].body as string).text as string
const readLastError = async () => (await db.select().from(slackChannel))[0]?.lastError

let job: NotifySlackJob

/** An incident that opened at minute 1 and has since recovered, and a channel that failed before. */
beforeEach(async () => {
  vi.stubGlobal('fetch', slack)
  slack.mockClear()
  await db.delete(check)
  await db.delete(slackChannel)
  const userId = await insertTestUser(db)
  const [createdCheck] = await db
    .insert(check)
    .values({
      userId,
      name: 'Orders API',
      config: { method: 'GET', url: 'https://api.shop.com/orders', headers: [], body: null },
      intervalSeconds: 60,
    })
    .returning()
  const [channel] = await db
    .insert(slackChannel)
    .values({ userId, name: 'Alerts', webhookUrl: WEBHOOK_URL, lastError: 'An older problem' })
    .returning()
  if (!createdCheck || !channel) throw new Error('Insert returned no row')
  const checkId = createdCheck.id
  await db.insert(checkRun).values([
    { checkId, scheduledAt: minute(0), status: 'failed', errorMessage: 'The first failure' },
    { checkId, scheduledAt: minute(1), status: 'failed', errorMessage: 'The one that opened it' },
    { checkId, scheduledAt: minute(2), status: 'failed', errorMessage: 'A later failure' },
  ])
  const [opened] = await db
    .insert(incident)
    .values({
      checkId,
      startedAt: minute(0),
      openedAt: minute(1.5),
      recoveredAt: minute(5),
      resolvedAt: minute(6),
      resolvedReason: 'recovered',
    })
    .returning()
  if (!opened) throw new Error('Insert returned no incident')
  job = { channelId: channel.id, incidentId: opened.id, event: 'opened' }
})
afterEach(() => void vi.unstubAllGlobals())
afterAll(async () => {
  await db.delete(check)
  await db.delete(slackChannel)
  await close()
})

test('says that it started failing, with the failure that opened it', async () => {
  await sendSlackAlert(db, job, WEB_ORIGIN)
  expect(slack).toHaveBeenCalledOnce()
  expect(slack.mock.calls[0]![0]).toBe(WEBHOOK_URL)
  expect(sentText()).toContain('*Orders API started failing*')
  expect(sentText()).toContain('The one that opened it')
  expect(sentText()).toContain(`${WEB_ORIGIN}/incidents/${job.incidentId}`)
  expect(await readLastError()).toBeNull()
})

test('says that it recovered', async () => {
  await sendSlackAlert(db, { ...job, event: 'recovered' }, WEB_ORIGIN)
  expect(sentText()).toContain('*Orders API recovered*')
  expect(sentText()).toContain('Failed for 5m')
})

test('saves why it failed, and throws so that pg-boss tries again', async () => {
  slack.mockResolvedValueOnce(new Response('channel_is_archived', { status: 410 }))
  const problem = 'Slack refused the message (channel_is_archived)'
  await expect(sendSlackAlert(db, job, WEB_ORIGIN)).rejects.toThrow(problem)
  expect(await readLastError()).toBe(problem)
})

test.each([
  ['channel', () => db.delete(slackChannel)],
  ['check', () => db.delete(check)],
])('sends nothing once the %s is deleted', async (_, remove) => {
  await remove()
  await sendSlackAlert(db, job, WEB_ORIGIN)
  expect(slack).not.toHaveBeenCalled()
})
