import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { Hono, type Context } from 'hono'
import { serveStatic } from 'hono/serve-static'

/**
 * The built React app, for every path the API doesn't answer. Only used in production: in development,
 * Vite serves it.
 */
export function createClientRoutes(root: string) {
  const getContent = (path: string) => readFile(path).catch(() => null)

  return (
    new Hono()
      .all('/api/*', function handleUnknownApiPath(c) {
        return c.json({ error: 'Not found' }, 404)
      })
      // The file names contain a hash, so a file never changes.
      .get(
        '/assets/*',
        serveStatic({
          root,
          join,
          getContent,
          onFound: (_path, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
        }),
        // Not index.html: a browser asking for an old script would get a page instead.
        function handleMissingAsset(c) {
          return c.notFound()
        },
      )
      .get('*', serveStatic({ root, join, getContent }))
      // Every other path is a page of the React app, which has its own router.
      .get('*', async function handlePage(c: Context) {
        const page = await getContent(join(root, 'index.html'))
        if (!page) return c.notFound()
        return c.html(page.toString(), 200, { 'Cache-Control': 'no-cache' })
      })
  )
}
