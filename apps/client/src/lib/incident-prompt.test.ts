import { expect, test } from 'vite-plus/test'

import type { Evidence } from '@curlprit/db/evidence'

import { buildIncidentPrompt } from './incident-prompt'

const promptFor = (...contents: Evidence[]) =>
  buildIncidentPrompt({
    check: {
      name: 'Orders',
      method: 'GET',
      url: 'https://user:SECRET@api.example.com/orders?api_key=SECRET',
    },
    startedAt: '2026-01-01T10:00:00.000Z',
    evidence: contents.map((content, index) => ({ number: index + 1, content })),
  })
const jsonAssertion = (path: string, actual: string): Evidence => ({
  kind: 'assertions',
  failed: [
    {
      assertion: { source: 'json', path, operator: 'equals', value: 'ok' },
      actual,
      error: null,
      previous: '"ok"',
    },
  ],
})

test('describes the check and when it first failed, without credentials or run IDs', () => {
  const prompt = promptFor({
    kind: 'outcome',
    runId: 'failed-run-id',
    errorType: 'assertion',
    errorMessage: 'Expected a 2xx status, got 500',
    status: 500,
    lastPass: { runId: 'passed-run-id', scheduledAt: '2026-01-01T09:59:00.000Z', status: 200 },
  })
  expect(prompt).toContain('Check: Orders\n')
  expect(prompt).toContain('Request: GET https://api.example.com/orders\n')
  expect(prompt).toContain('First failure: 2026-01-01T10:00:00.000Z\n')
  expect(prompt).toContain('Expected a 2xx status, got 500')
  expect(prompt).toContain('2026-01-01T09:59:00.000Z')
  expect(prompt).not.toContain('SECRET')
  expect(prompt).not.toContain('run-id')
  // The reader's AI doesn't know Curlprit, and may take it for the API's name.
  expect(prompt).not.toMatch(/curlprit/i)
})

test('shows the values of known headers only', () => {
  const prompt = promptFor({
    kind: 'headers',
    changes: [
      { name: 'content-type', before: 'application/json', after: 'text/html' },
      { name: 'x-session', before: 'SECRET', after: null },
    ],
  })
  expect(prompt).toContain('text/html')
  expect(prompt).toContain('{"name":"x-session","before":"[hidden]","after":null}')
  expect(prompt).not.toContain('SECRET')
})

test('shows an ordinary assertion value', () => {
  expect(promptFor(jsonAssertion('$.status', '"degraded"'))).toContain('degraded')
})

test.each([
  ['$.accessToken', '"SECRET"'],
  // The name can also be inside the value.
  ['$.user', '{"password":"SECRET"}'],
])('hides the sensitive value at %s', (path, actual) => {
  const prompt = promptFor(jsonAssertion(path, actual))
  expect(prompt).toContain('"actual":"[hidden]"')
  expect(prompt).not.toContain('SECRET')
})

test('lists at most 50 changes', () => {
  const changes = Array.from({ length: 60 }, (_, index) => ({
    name: `$.field${index}`,
    before: 'string',
    after: null,
  }))
  const prompt = promptFor({ kind: 'fields', changes })
  expect(prompt).toContain('$.field49')
  expect(prompt).not.toContain('$.field50')
})
