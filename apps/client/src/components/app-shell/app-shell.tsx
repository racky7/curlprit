import { Search } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Kbd, MOD_KEY } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import type { Session } from '@/lib/auth-client'

import AppBreadcrumbs from './components/app-breadcrumbs'
import AppSidebar from './components/app-sidebar'
import CommandPalette from './components/command-palette'

type AppShellProps = React.PropsWithChildren<{ user: Session['user'] }>

/** Signed-in shell: sidebar, a header with breadcrumbs, and the page. */
export default function AppShell({ user, children }: AppShellProps) {
  const [paletteOpen, setPaletteOpen] = useState(false)

  return (
    <SidebarProvider>
      <AppSidebar user={user} />
      {/* A size container, so a page can stretch a bar across the full width with cqw units. */}
      <SidebarInset className="@container min-w-0">
        <header className="border-sidebar-border flex h-12 shrink-0 items-center gap-2 border-b px-4">
          {/* On phones the sidebar is off-canvas, so it opens from here; on wider screens its own button toggles it. */}
          <SidebarTrigger className="-ml-1 md:hidden" />
          <Separator
            orientation="vertical"
            className="mr-2 data-[orientation=vertical]:h-4 md:hidden"
          />
          <AppBreadcrumbs />
          <Button
            variant="outline"
            size="sm"
            className="text-muted-foreground ml-auto"
            aria-label="Search"
            aria-keyshortcuts="Meta+K Control+K"
            onClick={() => setPaletteOpen(true)}
          >
            <Search aria-hidden />
            <span className="max-sm:hidden">Search</span>
            <Kbd className="max-sm:hidden">{MOD_KEY} K</Kbd>
          </Button>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
      </SidebarInset>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </SidebarProvider>
  )
}
