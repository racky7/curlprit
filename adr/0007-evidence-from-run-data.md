# 0007: Evidence from run data

- Status: accepted
- Date: 2026-12-27

## Context

An incident says that a check is failing, but not what changed. Finding out means comparing the failure
with runs that passed. Those don't keep their response body, as bodies are large and can hold personal data
or secrets. An AI will explain incidents later, and has to point at facts that it didn't make up.

## Decision

- **Every run saves its response's field names and types**, such as `$.items[*].id: string`, and no values.
  They are read from the whole body. The part that failed runs keep is cut at 16 KB, and JSON that was cut
  can't be read.
- **A failure is compared with the last 5 passed runs.** Only what all of them agree on can count as changed,
  so optional fields, dates and request IDs drop out without a list of names to ignore.
- **A pg-boss job collects the evidence**, saved in the transaction that opens the incident. A crash can't
  lose it, and a problem with it can't stop the incident from opening.
- **It is saved once, as numbered rows.** Later runs don't change it, so others can refer to a number.

Keeping the newest passed body was the alternative. It would show every changed value, but it stores real
data, and one run can't tell a change from a field that comes and goes.

## Consequences

- A changed value only shows for fields that have an assertion.
- Field names can be data themselves, as in a map with email addresses as keys. They are saved too.
- Bodies with more than 500 fields aren't compared.
- Other checks may not have run yet when an incident opens. The evidence says so, and isn't updated.
