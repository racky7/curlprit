// Runs one check: claim the run, call the API, evaluate the response, save the result and update
// the check's incident.
import { and, DrizzleQueryError, eq } from 'drizzle-orm'

import { schema, type Db } from '@curlprit/db'
import type { Assertion } from '@curlprit/db/checks'
import type { Logger } from '@curlprit/log'

import { evaluateResponse } from './assertions'
import { evaluateCheck } from './evaluate-check'
import type { JobQueue } from './queues'
import { readResponseFields } from './response-fields'
import { sendRequest, type RequestResult } from './send-request'

const { check, checkRun } = schema

const MAX_STORED_BODY_BYTES = 16 * 1024

/** Throws only if the database can't be updated. Any other problem of ours is saved as `error`. */
export async function executeRun(
  db: Db,
  runId: string,
  logger: Pick<Logger, 'info' | 'error'>,
  queue: JobQueue,
): Promise<void> {
  // Stops a late worker from overwriting a run that was already closed.
  const stillRunning = and(eq(checkRun.id, runId), eq(checkRun.status, 'running'))

  try {
    // Claim the run, with the current settings of its check. Only one worker can succeed.
    const [run] = await db
      .update(checkRun)
      .set({ status: 'running', startedAt: new Date() })
      .from(check)
      .where(
        and(eq(checkRun.id, runId), eq(checkRun.status, 'pending'), eq(check.id, checkRun.checkId)),
      )
      .returning({
        checkId: check.id,
        config: check.config,
        assertions: check.assertions,
        timeoutMs: check.timeoutMs,
      })
    // Already taken by another worker, already closed, or deleted with its check.
    if (!run) return

    const { checkId, config, assertions, timeoutMs } = run
    const result = toRunResult(assertions, await sendRequest(config, timeoutMs))

    await db
      .update(checkRun)
      .set({ ...result, finishedAt: new Date() })
      .where(stillRunning)

    const { status, durationMs, errorType } = result
    logger.info({ runId, checkId, status, durationMs, errorType }, 'run finished')

    try {
      const change = await evaluateCheck(db, checkId, new Date(), queue)
      if (change) {
        const { type, incidentId } = change
        logger.info({ runId, checkId, incidentId }, `incident ${type}`)
      }
    } catch (error) {
      // The result is already saved, and the check's next run evaluates it again.
      logger.error({ err: error, runId, checkId }, 'incident evaluation failed')
    }
  } catch (error) {
    // Drizzle's message lists the query's values, which can include a response body.
    const err = error instanceof DrizzleQueryError ? error.cause : error
    logger.error({ err, runId }, 'run errored')
    await db
      .update(checkRun)
      .set({
        status: 'error',
        finishedAt: new Date(),
        errorType: 'internal',
        errorMessage: 'Something went wrong in Curlprit',
      })
      .where(stillRunning)
  }
}

function toRunResult(assertions: Assertion[], { durationMs, failure, response }: RequestResult) {
  // Postgres can't store NUL characters.
  const bodyBytes = new TextEncoder().encode(response?.body.replaceAll('\0', ''))
  const received = {
    durationMs,
    responseStatus: response?.status,
    responseHeaders: response?.headers,
    // `stream` leaves out a last character that the cut left incomplete.
    responseBody:
      response &&
      new TextDecoder().decode(bodyBytes.subarray(0, MAX_STORED_BODY_BYTES), { stream: true }),
  }
  if (failure) {
    const { type: errorType, message: errorMessage } = failure
    return { ...received, status: 'failed' as const, errorType, errorMessage }
  }

  // From the whole body: JSON that was cut off can't be read.
  const responseFields = readResponseFields(response.body)
  const { passed, results: assertionResults } = evaluateResponse(assertions, response)
  if (passed) {
    // Bodies are only kept to investigate failures. Those are compared with the fields of passed runs.
    return {
      ...received,
      responseBody: null,
      responseFields,
      assertionResults,
      status: 'passed' as const,
      errorType: null,
    }
  }

  const failedCount = assertionResults.filter((result) => !result.passed).length
  return {
    ...received,
    responseFields,
    assertionResults,
    status: 'failed' as const,
    errorType: 'assertion' as const,
    errorMessage:
      assertions.length === 0
        ? `Expected a 2xx status, got ${response.status}`
        : `${failedCount} of ${assertions.length} assertions failed`,
  }
}
