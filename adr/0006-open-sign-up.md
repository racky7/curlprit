# 0006: Open sign-up

- Status: accepted
- Date: 2026-12-26

## Context

Curlprit is for anyone who wants to monitor their APIs, not only for the person who runs it. It had one
account, made by a script.

## Decision

- **Anyone can create an account** on the sign-up page, with Better Auth's own email and password sign-up.
- **Everyone has their own checks**, and can't see or change anyone else's.
- **Emails aren't verified**, as Curlprit can't send any yet.

Invite links from the Owner were the alternative. They would keep strangers out, but that isn't the product.

## Consequences

- Strangers choose the addresses that Curlprit requests. Before it goes on the internet, private addresses
  have to be blocked, and each user's checks need a limit.
- Someone can sign up with an email that isn't theirs, and a forgotten password can't be reset, until
  Curlprit can send email.
