# 0005: Encrypt secrets in Postgres

- Status: accepted
- Date: 2026-12-26

## Context

The Owner should be able to connect Slack from the settings page, without editing files on the server. The
bot token then has to be stored. It works like a password, so a copy or backup of the database must not
reveal it.

## Decision

- **AES-256-GCM**, with a random nonce for each value, using Node's built-in crypto.
- **The key is `SECRETS_KEY`**, an environment variable that the server and worker need to start. It is
  separate from `BETTER_AUTH_SECRET`, so either can change alone.
- **Each secret is bound to what it's for**, such as `slack.bot_token`. Copied into another field, it can't
  be decrypted.
- **Secrets are write-only.** The API returns only a token's last 4 characters.
- **Slack's settings live only in the database**, in one row. The environment variables are gone, so it's
  always clear which settings apply. The worker reads them for every message, so changes need no restart.

A key service or Postgres's `pgcrypto` were the alternatives. The first is one more thing to run, and the
second sends the key to the database.

## Consequences

- Someone who can read both the database and the environment can read the secrets.
- If `SECRETS_KEY` is lost or changed, the Slack token has to be pasted again.
- Stored values start with a version, so another key or format can be added later.
