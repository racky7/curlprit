import { afterAll, beforeEach, expect, test } from 'vite-plus/test'

import { createDb, schema } from '.'
import { testDatabaseUrl } from './test-database'

const { slackConnection } = schema
const { db, close } = createDb(testDatabaseUrl(), { max: 1 })

const connection = {
  botTokenEncrypted: 'v1.nonce.data',
  tokenHint: 'abcd',
  teamId: 'T1',
  teamName: 'Acme',
}
const UNIQUE_VIOLATION = '23505'
const CHECK_VIOLATION = '23514'

beforeEach(async () => {
  await db.delete(slackConnection)
})
afterAll(async () => {
  await db.delete(slackConnection)
  await close()
})

test('there is at most one connection', async () => {
  await db.insert(slackConnection).values(connection)
  await expect(db.insert(slackConnection).values(connection)).rejects.toMatchObject({
    cause: { code: UNIQUE_VIOLATION },
  })
  await expect(db.insert(slackConnection).values({ ...connection, id: 2 })).rejects.toMatchObject({
    cause: { code: CHECK_VIOLATION },
  })
})

test('a channel needs both its ID and its name', async () => {
  await expect(
    db.insert(slackConnection).values({ ...connection, channelId: 'C1' }),
  ).rejects.toMatchObject({ cause: { code: CHECK_VIOLATION } })
})
