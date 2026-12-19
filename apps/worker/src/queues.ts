/** Queue names and payloads for the job pipeline (see the architecture doc, section 2). */
export const QUEUES = {
  runCheck: 'run-check',
} as const

export type RunCheckJob = {
  checkId: string
  /** ISO start of the schedule slot this run belongs to. */
  slotStart: string
}
