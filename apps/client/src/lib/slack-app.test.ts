import { expect, test } from 'vite-plus/test'

import { CREATE_SLACK_APP_URL } from './slack-app'

test('the link opens a new Slack app with the permissions Curlprit needs', () => {
  const { origin, pathname, searchParams } = new URL(CREATE_SLACK_APP_URL)
  expect(origin + pathname).toBe('https://api.slack.com/apps')
  expect(searchParams.get('new_app')).toBe('1')
  // Not every decoder turns a plus back into a space.
  expect(CREATE_SLACK_APP_URL).not.toContain('+')
  expect(JSON.parse(searchParams.get('manifest_json') ?? '')).toMatchObject({
    display_information: { name: 'Curlprit' },
    oauth_config: {
      scopes: { bot: ['chat:write', 'chat:write.public', 'channels:read', 'groups:read'] },
    },
    settings: { token_rotation_enabled: false },
  })
})
