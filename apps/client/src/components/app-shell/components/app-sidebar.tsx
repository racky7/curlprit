import { Link, useLocation } from '@tanstack/react-router'

import { LogoMark, Wordmark } from '@/components/logo'
import { Kbd, MOD_KEY } from '@/components/ui/kbd'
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
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Session } from '@/lib/auth-client'

import { footerNavItems, isNavActive, navItems, type NavItem } from '../nav'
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
    <Sidebar collapsible="icon" className="border-sidebar-border">
      {/* Collapsed to icons, only the toggle shows. */}
      <SidebarHeader className="flex-row items-center justify-between group-data-[collapsible=icon]:justify-center">
        <Link
          to="/"
          aria-label="curlprit, go to dashboard"
          className="flex h-12 items-center gap-2 rounded-md px-2 group-data-[collapsible=icon]:hidden"
        >
          <LogoMark className="text-foreground size-6" />
          <Wordmark className="text-foreground text-lg" />
        </Link>
        <Tooltip>
          <TooltipTrigger
            render={
              <SidebarTrigger
                className="text-muted-foreground max-md:hidden"
                aria-keyshortcuts="Meta+B Control+B"
              />
            }
          />
          <TooltipContent side="right">
            Toggle sidebar <Kbd>{MOD_KEY} B</Kbd>
          </TooltipContent>
        </Tooltip>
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
          {footerNavItems.map((item) => (
            <NavItemButton key={item.to} item={item} />
          ))}
          <SidebarMenuItem>
            <UserMenu user={user} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
