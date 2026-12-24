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
