import { afterEach, describe, expect, test, vi } from 'vite-plus/test'

import { createSlackChannelSchema, postToSlack } from './slack'

const WEBHOOK_URL = 'https://hooks.slack.com/services/T000/B000/secret'

describe('createSlackChannelSchema', () => {
  test('accepts a webhook URL, and trims what was pasted', () => {
    const input = { name: ' #alerts ', webhookUrl: ` ${WEBHOOK_URL}\n` }
    expect(createSlackChannelSchema.parse(input)).toEqual({
      name: '#alerts',
      webhookUrl: WEBHOOK_URL,
    })
  })

  test.each([
    'http://hooks.slack.com/services/T000/B000/secret',
    'https://hooks.slack.com.evil.com/services/T000/B000/secret',
    'https://evil.com/?https://hooks.slack.com/services/T000/B000/secret',
    'https://hooks.slack.com@evil.com/services/T000/B000/secret',
    'https://hooks.slack.com/services/../B000/secret',
    'https://hooks.slack.com/services/T000/B000',
    'http://localhost:4100',
  ])('refuses %s', (webhookUrl) => {
    expect(createSlackChannelSchema.safeParse({ name: 'Alerts', webhookUrl }).success).toBe(false)
  })
})

describe('postToSlack', () => {
  afterEach(() => void vi.unstubAllGlobals())

  test('posts the text as JSON', async () => {
    const fetchStub = vi.fn(async (_url: string, _init: RequestInit) => new Response('ok'))
    vi.stubGlobal('fetch', fetchStub)

    await postToSlack(WEBHOOK_URL, 'Hello')

    const [url, init] = fetchStub.mock.calls[0]!
    expect(url).toBe(WEBHOOK_URL)
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ text: 'Hello' }) })
  })

  test("says why Slack refused, in Slack's own words", async () => {
    vi.stubGlobal('fetch', async () => new Response('no_service', { status: 404 }))
    await expect(postToSlack(WEBHOOK_URL, 'Hello')).rejects.toThrow(
      'Slack refused the message (no_service)',
    )
  })

  test('falls back to the status when the answer is a page', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html>…</html>', { status: 503 }))
    await expect(postToSlack(WEBHOOK_URL, 'Hello')).rejects.toThrow(
      'Slack refused the message (503)',
    )
  })

  test("never passes on fetch's own error, which can hold the URL", async () => {
    vi.stubGlobal('fetch', async () => {
      throw Object.assign(new Error(`Unable to connect to ${WEBHOOK_URL}`), { path: WEBHOOK_URL })
    })
    const error: unknown = await postToSlack(WEBHOOK_URL, 'Hello').catch((reason) => reason)
    expect(error).toEqual(new Error("Couldn't reach Slack"))
    expect(error).not.toHaveProperty('cause')
    expect(error).not.toHaveProperty('path')
  })
})
