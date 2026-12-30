import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, expect, test } from 'vite-plus/test'

import { createClientRoutes } from './client'

let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'curlprit-client-'))
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'index.html'), '<h1>Curlprit</h1>')
  await writeFile(join(root, 'favicon.svg'), '<svg />')
  await writeFile(join(root, 'assets/index-abc123.js'), 'start()')
})
afterAll(() => rm(root, { recursive: true }))

test.each(['/', '/checks/some-id'])('%s is the React app, never cached', async (path) => {
  const response = await createClientRoutes(root).request(path)

  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/html')
  expect(response.headers.get('cache-control')).toBe('no-cache')
  expect(await response.text()).toBe('<h1>Curlprit</h1>')
})

test('an asset is cached for a year', async () => {
  const response = await createClientRoutes(root).request('/assets/index-abc123.js')

  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('text/javascript')
  expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  expect(await response.text()).toBe('start()')
})

test('an asset from an older version is a 404, not the React app', async () => {
  const response = await createClientRoutes(root).request('/assets/index-old.js')

  expect(response.status).toBe(404)
})

test('other files are served as they are', async () => {
  const response = await createClientRoutes(root).request('/favicon.svg')

  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toContain('image/svg+xml')
})

test('an unknown API path is a JSON 404, not the React app', async () => {
  const response = await createClientRoutes(root).request('/api/nope')

  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: 'Not found' })
})

test('without a build, pages are a 404', async () => {
  const response = await createClientRoutes(join(root, 'missing')).request('/')

  expect(response.status).toBe(404)
})
