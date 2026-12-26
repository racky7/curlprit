import { afterEach, expect, test, vi } from 'vite-plus/test'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

/** The environment is read on import, so each test imports it again. */
async function loadSlackConfig(token: string, channelId: string) {
  vi.stubEnv('DATABASE_URL', 'postgres://localhost:5432/curlprit')
  vi.stubEnv('SLACK_BOT_TOKEN', token)
  vi.stubEnv('SLACK_CHANNEL_ID', channelId)
  vi.resetModules()
  return (await import('./env')).slackConfig
}

test('Slack is on with a token and a channel, and off with neither', async () => {
  expect(await loadSlackConfig('test-token', 'C1')).toEqual({
    token: 'test-token',
    channelId: 'C1',
  })
  expect(await loadSlackConfig('', '')).toBeNull()
})

test.each([
  ['test-token', ''],
  ['', 'C1'],
])('half a Slack setup stops the worker: token "%s", channel "%s"', async (token, channelId) => {
  await expect(loadSlackConfig(token, channelId)).rejects.toThrow(
    'Set both SLACK_BOT_TOKEN and SLACK_CHANNEL_ID, or neither',
  )
})
