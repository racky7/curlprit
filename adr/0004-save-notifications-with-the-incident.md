# 0004: Save notifications with the incident

- Status: accepted
- Date: 2026-12-26

## Context

Slack should hear about every incident that opens or recovers, in one thread per incident. Slack can be
down or refuse a message, and the worker can crash at any point. Neither may lose an alert or hold up
monitoring.

## Decision

- **A `notification` row and its pg-boss job** are saved in the transaction that opens or resolves the
  incident. Either all of it is saved or none of it.
- **A bot token**, not an incoming webhook: webhooks don't return the message ID that replies need.
- **One message is sent at a time**, by a `singleton` queue. This keeps threads in order and suits
  Slack's limit of about one message per second per channel.
- **Temporary problems** are tried again 10 times over about half an hour. Problems with the setup, such
  as a wrong token, fail at once.
- **The token is an environment variable**, as there is no encrypted storage for secrets yet. Replaced by
  [0005](0005-encrypt-secrets-in-postgres.md).

Calling Slack straight after the transaction was the alternative. It needs no table, but a crash or a
short Slack outage would lose the alert.

## Consequences

- A message can be sent twice if the worker crashes, or loses its connection, just after Slack accepts
  it. Slack documents no way to prevent this, and a duplicate is better than a missed alert.
- After a crash while sending, other messages wait until the lost job expires, a minute or two later.
- If the worker loses its own network, every check fails. Once it's back, Slack gets false messages.
