export interface Crumb {
  label: string
  to: string
}

interface MatchLike {
  pathname: string
  staticData: { crumb?: string }
  loaderData?: unknown
}

/**
 * Turns the matched route chain (outermost first) into breadcrumbs. The label is the route's
 * `staticData.crumb`, or the `crumb` its loader returned when it depends on the data.
 */
export function crumbsFromMatches(matches: readonly MatchLike[]): Crumb[] {
  const crumbs: Crumb[] = []
  for (const { pathname, staticData, loaderData } of matches) {
    const label = loadedCrumb(loaderData) ?? staticData.crumb
    if (!label) continue
    // A pathless parent and its index route share a path: keep only the first crumb for it.
    if (crumbs.at(-1)?.to === pathname) continue
    crumbs.push({ label, to: pathname })
  }
  return crumbs
}

function loadedCrumb(loaderData: unknown): string | undefined {
  if (typeof loaderData !== 'object' || loaderData === null || !('crumb' in loaderData)) return
  return typeof loaderData.crumb === 'string' ? loaderData.crumb : undefined
}
