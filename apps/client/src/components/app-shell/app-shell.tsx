import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import type { Session } from '@/lib/auth-client'

import AppBreadcrumbs from './components/app-breadcrumbs'
import AppSidebar from './components/app-sidebar'

type AppShellProps = React.PropsWithChildren<{ user: Session['user'] }>

/** Signed-in shell: sidebar, a header with breadcrumbs, and the page. */
export default function AppShell({ user, children }: AppShellProps) {
  return (
    <SidebarProvider>
      <AppSidebar user={user} />
      {/* A size container, so a page can stretch a bar across the full width with cqw units. */}
      <SidebarInset className="@container min-w-0">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <AppBreadcrumbs />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}
