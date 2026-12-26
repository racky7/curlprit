/** Posts a test message to Slack, to find a wrong token or channel before an incident does. */
import { createLogger } from '@curlprit/log'

import { slackConfig } from '../src/env'
import { postMessage } from '../src/slack'

const logger = createLogger({ service: 'worker' })
if (!slackConfig) throw new Error('Set SLACK_BOT_TOKEN and SLACK_CHANNEL_ID in .env')

const { channelId } = slackConfig
const result = await postMessage(slackConfig, {
  channelId,
  text: 'Curlprit can post here. Incidents will show up in this channel.',
})
if (result.ok) {
  logger.info({ channelId }, 'slack test message sent')
} else {
  logger.error({ channelId, error: result.error }, 'slack test message failed')
  process.exitCode = 1
}
