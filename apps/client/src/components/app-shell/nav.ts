import { Activity, Bell, Zap, type LucideIcon } from 'lucide-react'

import type { FileRoutesByTo } from '@/routeTree.gen'

/** A path the router knows, so nav links are checked at compile time. */
type AppPath = keyof FileRoutesByTo

export interface NavItem {
  title: string
  to: AppPath
  icon: LucideIcon
  /** Path prefixes that also mark this item active, e.g. pages nested under it. */
  activeFor?: readonly string[]
}

/** Sidebar navigation: the pages used day to day. Settings is in the user menu, as Account. */
export const navItems: NavItem[] = [
  { title: 'Dashboard', to: '/', icon: Activity, activeFor: ['/checks'] },
  { title: 'Incidents', to: '/incidents', icon: Zap },
  { title: 'Notifications', to: '/notifications', icon: Bell },
]

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix.replace(/\/$/, '')}/`)
}

/** Whether a nav item is the current section. `/` matches only itself, not every page. */
export function isNavActive(item: Pick<NavItem, 'to' | 'activeFor'>, pathname: string): boolean {
  const own = item.to === '/' ? pathname === '/' : isUnder(pathname, item.to)
  return own || (item.activeFor ?? []).some((prefix) => isUnder(pathname, prefix))
}
