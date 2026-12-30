import { describe, expect, test } from 'vite-plus/test'

import { createSlackChannelSchema } from './slack'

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
