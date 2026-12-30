// Sends messages to Slack. The server posts tests with it, and the worker posts alerts.

const TIMEOUT_MS = 10_000

/** Throws if Slack didn't accept the message, with a reason that is safe to show and log. */
export async function postToSlack(webhookUrl: string, text: string): Promise<void> {
  let response: Response
  let answer: string
  try {
    response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    answer = await response.text()
  } catch {
    // The original error can hold the URL, which is a secret.
    throw new Error("Couldn't reach Slack")
  }
  if (response.ok) return
  // Slack answers with a code such as `no_service`, but an outage can return a whole page.
  const reason = /^\w{1,50}$/.test(answer) ? answer : response.status
  throw new Error(`Slack refused the message (${reason})`)
}
