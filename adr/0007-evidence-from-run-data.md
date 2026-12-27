# 0007: Evidence from run data

- Status: accepted
- Date: 2026-12-27

## Context

An incident says that a check is failing, but not what changed. Finding out means comparing the failure
with runs that passed. An AI will explain incidents later, and has to point at facts that it didn't make up.

## Decision

- **Every run saves the first 16 KB of its response body**, not only failed ones, so there is something to
  compare a failure with.
- **A failure is compared with the last 5 passed runs**, by headers and by field names and types. If they all
  agree on something and the failed run doesn't, it changed. Optional fields, dates and request IDs differ
  between passed runs, so they aren't reported. This needs at least 2 passed runs.
- **A pg-boss job collects the evidence**, saved in the transaction that opens the incident. A crash can't
  lose it, and a problem with it can't stop the incident from opening.
- **It is saved once, as numbered rows.** Later runs don't change it, so others can refer to a number.

Saving only the field names and types of passed runs was the alternative. It takes less space and holds no
customer data, but it needs a second format next to the body, and more code to explain.

## Consequences

- Bodies can hold personal data or secrets, and aren't encrypted yet. That comes before they are sent to an AI.
- Every run takes up to 16 KB, and old runs aren't deleted yet.
- JSON over 16 KB is cut, so its fields aren't compared. The status, headers and assertions still are.
- Other checks may not have run yet when an incident opens. The evidence says so, and isn't updated.
