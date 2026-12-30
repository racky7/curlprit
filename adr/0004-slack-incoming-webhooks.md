# 0004: Slack alerts through incoming webhooks

- Status: accepted
- Date: 2026-12-30

## Context

An incident is only useful if someone hears about it. Anyone can sign up, so each user has to be able to
connect Slack without help, and Curlprit has to be safe when strangers do so.

## Decision

- **Users paste an incoming webhook URL**, for up to 5 channels. Each channel gets a message when an incident
  opens and when it recovers.
- **Only `https://hooks.slack.com/services/…` is accepted.** Otherwise a user could make Curlprit call any
  address, including its own private network.
- **A test button checks a URL**, before or after saving it. Saving doesn't post anything by itself, so a wrong
  URL can be saved.
- **Alerts are queued in the incident's transaction**, so an incident is never saved without them.
- **Each channel has its own job.** If one channel fails, only that one is tried again: 8 times, over 20 to 40
  minutes. The Notifications page shows the latest error.

A Slack app with a bot token was the alternative. It can reply in a thread and list channels, but it needs
more setup in Slack, more code and a much more powerful secret.

## Consequences

- A recovery is a separate message, not a reply. Webhooks don't return the message ID that a thread needs.
- The URLs are stored as plain text, like the headers of checks. The API never returns them and they are never
  logged, but a copy of the database reveals them. They can only be used to post to their channel.
- If the worker crashes just after Slack accepts a message, it is sent twice. That is better than losing it.
- After a Slack outage, a recovery can arrive before the failure. Both messages show their times.
