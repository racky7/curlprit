import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vite-plus/test'

import { getChannel, getWorkspace, listChannels, postMessage, type SlackAccess } from '.'

type Reply = { status?: number; body: object }
/** Slack's next answers. */
let replies: Reply[]
let requests: { path?: string; authorization?: string; fields: Record<string, string> }[]
let server: Server
let access: SlackAccess

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const fields = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    requests.push({ path: request.url, authorization: request.headers.authorization, fields })
    const { status = 200, body } = replies.shift() ?? { status: 500, body: {} }
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  access = { token: 'test-token', apiUrl: `http://127.0.0.1:${port}` }
})
beforeEach(() => {
  replies = []
  requests = []
})
afterAll(async () => {
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
})

const channel = (id: string, fields = {}) => ({ id, name: `name-${id}`, ...fields })

test('a message is posted with the token, without link previews', async () => {
  replies = [{ body: { ok: true, channel: 'C1', ts: '1.2' } }]
  expect(await postMessage(access, { channelId: 'C1', text: 'a & b' })).toEqual({
    ok: true,
    channelId: 'C1',
    ts: '1.2',
  })
  expect(requests).toEqual([
    {
      path: '/chat.postMessage',
      authorization: 'Bearer test-token',
      fields: { channel: 'C1', text: 'a & b', unfurl_links: 'false', unfurl_media: 'false' },
    },
  ])
})

test("a token's workspace is found", async () => {
  replies = [{ body: { ok: true, team_id: 'T1', team: 'Acme', user: 'bot' } }]
  expect(await getWorkspace(access)).toEqual({ ok: true, id: 'T1', name: 'Acme' })
})

describe('the channel list', () => {
  const page = (id: string, next_cursor: string): Reply => ({
    body: { ok: true, channels: [channel(id)], response_metadata: { next_cursor } },
  })

  test("follows Slack's pages", async () => {
    replies = [
      page('C1', 'next'),
      { body: { ok: true, channels: [channel('C2', { is_private: true })] } },
    ]
    expect(await listChannels(access)).toEqual({
      ok: true,
      channels: [
        { id: 'C1', name: 'name-C1', isPrivate: false },
        { id: 'C2', name: 'name-C2', isPrivate: true },
      ],
      hasMore: false,
    })
    expect(requests.map(({ fields }) => fields.cursor)).toEqual([undefined, 'next'])
    expect(requests[0]?.fields).toEqual({
      types: 'public_channel,private_channel',
      exclude_archived: 'true',
      limit: '200',
    })
  })

  test('stops after 10 pages, and says there are more', async () => {
    replies = Array.from({ length: 11 }, (_, index) => page(`C${index}`, 'next'))
    const result = await listChannels(access)
    expect(result).toMatchObject({ ok: true, hasMore: true })
    expect(requests).toHaveLength(10)
  })

  test('fails as a whole if one page fails', async () => {
    replies = [page('C1', 'next'), { body: { ok: false, error: 'ratelimited' } }]
    expect(await listChannels(access)).toEqual({
      ok: false,
      error: 'ratelimited',
      isTemporary: true,
    })
  })
})

test('an archived channel is refused', async () => {
  replies = [
    { body: { ok: true, channel: channel('C1') } },
    { body: { ok: true, channel: channel('C2', { is_archived: true }) } },
  ]
  expect(await getChannel(access, 'C1')).toEqual({ ok: true, id: 'C1', name: 'name-C1' })
  expect(await getChannel(access, 'C2')).toEqual({
    ok: false,
    error: 'is_archived',
    isTemporary: false,
  })
})

test.each<[string, boolean, Reply]>([
  ['HTTP 503', true, { status: 503, body: {} }],
  ['HTTP 429', true, { status: 429, body: {} }],
  ['internal_error', true, { body: { ok: false, error: 'internal_error' } }],
  ['No valid answer from Slack', true, { body: { ok: true } }],
  ['invalid_auth', false, { body: { ok: false, error: 'invalid_auth' } }],
])('%s is a failure, temporary: %s', async (error, isTemporary, reply) => {
  replies = [reply]
  expect(await getWorkspace(access)).toEqual({ ok: false, error, isTemporary })
})
