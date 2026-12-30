// Writes the Slack messages. Slack is outside Curlprit, so they leave out anything that can hold a
// secret: query strings, headers, bodies, and the values of JSON assertions.
import type { schema } from '@curlprit/db'

type Check = Pick<typeof schema.check.$inferSelect, 'name' | 'config'>
type Incident = Pick<typeof schema.incident.$inferSelect, 'id' | 'startedAt' | 'recoveredAt'>
export type FailedRun = Pick<
  typeof schema.checkRun.$inferSelect,
  'errorMessage' | 'assertionResults'
>

export function openedText(
  { name, config }: Check,
  incident: Incident,
  failedRun: FailedRun | undefined,
  webOrigin: string,
): string {
  const { host, pathname } = new URL(config.url)
  return [
    `:red_circle: *${escape(name)} started failing*`,
    `\`${config.method} ${escape(host + pathname)}\``,
    escape(describeFailure(failedRun)),
    `First failure ${slackTime(incident.startedAt)} · ${incidentLink(incident, webOrigin)}`,
  ].join('\n')
}

export function recoveredText({ name }: Check, incident: Incident, webOrigin: string): string {
  const { startedAt, recoveredAt } = incident
  if (!recoveredAt) throw new Error('The incident has not recovered')
  const seconds = Math.round((recoveredAt.getTime() - startedAt.getTime()) / 1000)
  const duration = new Intl.DurationFormat('en', { style: 'narrow' }).format({
    days: Math.floor(seconds / 86_400),
    hours: Math.floor(seconds / 3600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  })
  return [
    `:large_green_circle: *${escape(name)} recovered*`,
    `Failed for ${duration} · passing since ${slackTime(recoveredAt)} · ${incidentLink(incident, webOrigin)}`,
  ].join('\n')
}

function describeFailure(run: FailedRun | undefined): string {
  const failed = run?.assertionResults?.filter((result) => !result.passed) ?? []
  const [first] = failed
  if (!first) return run?.errorMessage ?? 'The check failed'

  const { assertion, actual } = first
  const others = failed.length > 1 ? `, and ${failed.length - 1} more` : ''
  if (assertion.source === 'json') return `${assertion.path} didn't match${others}`
  const expected = `${assertion.operator === 'equals' ? '' : 'other than '}${assertion.value}`
  return `Expected status ${expected}, got ${actual}${others}`
}

/** Slack's three special characters. Without this, a check's name could notify the whole channel. */
function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/** Slack shows it in each reader's own time zone; the ISO time is for apps that can't. */
function slackTime(time: Date): string {
  return `<!date^${Math.floor(time.getTime() / 1000)}^{date_short_pretty} at {time}|${time.toISOString()}>`
}

function incidentLink({ id }: Incident, webOrigin: string): string {
  return `<${new URL(`/incidents/${id}`, webOrigin).href}|View incident>`
}
