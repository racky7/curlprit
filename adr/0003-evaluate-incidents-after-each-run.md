# 0003: Evaluate incidents after each run

- Status: accepted
- Date: 2026-12-24

## Context

A check that starts failing should open one incident, and recovering should close it. A single failure is
often a blip, but checks run as rarely as once a day, so waiting for more runs can take a long time.
Several workers can finish runs of the same check together.

## Decision

- **After each run**, once its result is saved, the worker evaluates that check in a separate
  transaction. A check's health only changes when a run finishes, so nothing needs polling.
- **2 of the last 3** passed or failed runs must have failed to open an incident, and the last 2 must
  have passed to resolve it. Runs that failed because of Curlprit don't count.
- **Confirmation runs:** when the latest run disagrees with the current state but isn't enough to change
  it, the check's next run is moved to 30 seconds from now.
- **A lock on the check** makes evaluations take turns, and a unique index allows one open incident per
  check.
- **One incident per check.** Checks on the same host are not grouped.

A watcher polling every 5 seconds was the alternative. It would recover sooner after a crash, but it
would mostly recheck checks that have no new result.

## Consequences

- If the worker crashes between saving and evaluating, the check's next run evaluates it instead.
- A confirmation run shifts the check's schedule, for example from 11:00 to 11:00:30.
- One outage that affects 5 checks opens 5 incidents.
