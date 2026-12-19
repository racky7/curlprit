import { createDb } from '@curlprit/db'

import { env } from './env'

export const { db, sql, close: closeDatabase } = createDb(env.DATABASE_URL)
