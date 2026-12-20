import { Link, useLocation } from '@tanstack/react-router'

import { LogoMark, Wordmark } from '@/components/logo'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import type { Session } from '@/lib/auth-client'

import { isNavActive, navItems, type NavItem } from '../nav'
import UserMenu from './user-menu'

function NavItemButton({ item }: { item: NavItem }) {
  const pathname = useLocation({ select: (location) => location.pathname })
  const isActive = isNavActive(item, pathname)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link to={item.to} aria-current={isActive ? 'page' : undefined} />}
        isActive={isActive}
        tooltip={item.title}
      >
        <item.icon aria-hidden />
        <span>{item.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

type AppSidebarProps = { user: Session['user'] }

export default function AppSidebar({ user }: AppSidebarProps) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          to="/"
          aria-label="curlprit, go to dashboard"
          className="flex h-12 items-center gap-2 rounded-md px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <LogoMark className="text-foreground size-6" />
          <Wordmark className="text-foreground text-lg group-data-[collapsible=icon]:hidden" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <NavItemButton key={item.to} item={item} />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserMenu user={user} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
