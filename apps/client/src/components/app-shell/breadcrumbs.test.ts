import { describe, expect, test } from 'vite-plus/test'

import { crumbsFromMatches } from './breadcrumbs'

const match = (pathname: string, crumb?: string) => ({ pathname, staticData: { crumb } })

describe('crumbsFromMatches', () => {
  test('builds one crumb per route with a crumb, outermost first', () => {
    expect(
      crumbsFromMatches([match('/'), match('/', 'Dashboard'), match('/checks/new', 'New check')]),
    ).toEqual([
      { label: 'Dashboard', to: '/' },
      { label: 'New check', to: '/checks/new' },
    ])
  })

  test("prefers a crumb from the route's loader, once it has loaded", () => {
    const check = match('/checks/c1', 'Check')
    expect(crumbsFromMatches([{ ...check, loaderData: { crumb: 'Health check' } }])).toEqual([
      { label: 'Health check', to: '/checks/c1' },
    ])
    expect(crumbsFromMatches([{ ...check, loaderData: undefined }])).toEqual([
      { label: 'Check', to: '/checks/c1' },
    ])
  })

  test('skips routes without a crumb', () => {
    expect(crumbsFromMatches([match('/'), match('/x', '')])).toEqual([])
  })

  test('collapses a parent and its index route into one crumb', () => {
    expect(crumbsFromMatches([match('/', 'Dashboard'), match('/', 'Dashboard')])).toEqual([
      { label: 'Dashboard', to: '/' },
    ])
  })
})
