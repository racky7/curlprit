import type { Assertion } from '@curlprit/db/checks'

const UNITS = [
  { name: 'hour', seconds: 3_600 },
  { name: 'minute', seconds: 60 },
  { name: 'second', seconds: 1 },
]

/** In the largest unit that divides it evenly, leaving out "1.5 minutes": 90 is "90 seconds". */
export function formatInterval(seconds: number): string {
  const unit = UNITS.find((candidate) => seconds % candidate.seconds === 0) ?? UNITS[2]!
  const count = seconds / unit.seconds
  return `${count} ${unit.name}${count === 1 ? '' : 's'}`
}

export function formatDuration(milliseconds: number): string {
  return `${milliseconds.toLocaleString('en')} ms`
}

/** The share of runs that passed. Rounded down, so it's only 100% if nothing failed. */
export function formatUptime(passed: number, failed: number): string {
  return `${Math.floor((passed * 10_000) / (passed + failed)) / 100}%`
}

/** How long something lasted, in its two largest units: "45s", "12m 5s", "3h 0m" or "2d 4h". */
export function formatElapsed(from: string, to: string | number): string {
  // Never negative, even if the user's clock is behind the server's.
  const seconds = Math.max(0, Math.round((new Date(to).getTime() - Date.parse(from)) / 1_000))
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`
  if (hours > 0) return `${hours}h ${minutes % 60}m`
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`
  return `${seconds}s`
}

/** In its largest whole unit, rounded down: "45 seconds ago", "7 minutes ago" or "10 days ago". */
export function formatTimeAgo(time: string, now: number): string {
  // Never in the future, even if the user's clock is behind the server's.
  const seconds = Math.max(0, Math.floor((now - Date.parse(time)) / 1_000))
  const units = [{ name: 'day', seconds: 86_400 }, ...UNITS]
  const unit = units.find((candidate) => seconds >= candidate.seconds) ?? UNITS[2]!
  const count = Math.floor(seconds / unit.seconds)
  return `${count} ${unit.name}${count === 1 ? '' : 's'} ago`
}

/** In the user's own time zone and format. Takes an ISO string, as the API returns. */
export function formatTime(time: string): string {
  return new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}

/** Text values are quoted, so the text "42" doesn't read as the number 42. */
export function describeAssertion(assertion: Assertion): string {
  if (assertion.source === 'status') {
    return `Status ${assertion.operator === 'equals' ? 'is' : 'is not'} ${assertion.value}`
  }
  const { operator, path, value } = assertion
  switch (operator) {
    case 'equals':
      return `${path} is ${JSON.stringify(value)}`
    case 'contains':
      return `${path} contains ${JSON.stringify(value)}`
    case 'matches':
      return `${path} matches /${value}/`
  }
}
