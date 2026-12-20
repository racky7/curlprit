export interface Crumb {
  label: string
  to: string
}

interface MatchLike {
  pathname: string
  staticData: { crumb?: string }
}

/** Turns the matched route chain (outermost first) into breadcrumbs, from each route's `crumb`. */
export function crumbsFromMatches(matches: readonly MatchLike[]): Crumb[] {
  const crumbs: Crumb[] = []
  for (const { pathname, staticData } of matches) {
    if (!staticData.crumb) continue
    // A pathless parent and its index route share a path: keep only the first crumb for it.
    if (crumbs.at(-1)?.to === pathname) continue
    crumbs.push({ label: staticData.crumb, to: pathname })
  }
  return crumbs
}
