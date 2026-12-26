/** What the Slack app is called and may do. The bot can't read messages. */
const MANIFEST = {
  display_information: {
    name: 'Curlprit',
    description: 'Posts when an API check fails or recovers',
  },
  features: { bot_user: { display_name: 'Curlprit' } },
  oauth_config: {
    scopes: {
      bot: [
        'chat:write',
        // Public channels, without an invite.
        'chat:write.public',
        // The channel list: public ones, and private ones the bot was added to.
        'channels:read',
        'groups:read',
      ],
    },
  },
  // With rotation on, the pasted token would expire after 12 hours.
  settings: { token_rotation_enabled: false },
}

/** Opens Slack's "create app" page with everything filled in. */
export const CREATE_SLACK_APP_URL = `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(MANIFEST))}`
