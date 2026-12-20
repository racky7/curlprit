/**
 * Where to go after sign-in: the `redirect` search param, if it is an in-app path.
 * Anything else (absolute URLs, protocol-relative `//host`, `/\host`) falls back to the dashboard.
 */
export function returnPath(redirect: unknown): string {
  if (typeof redirect === 'string' && /^\/(?![/\\])/.test(redirect)) return redirect
  return '/'
}
