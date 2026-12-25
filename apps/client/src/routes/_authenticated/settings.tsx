import { createFileRoute, Link, Outlet, useMatchRoute } from '@tanstack/react-router'

import { PageHeader } from '@/components/app-shell'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const tabs = [
  { to: '/settings/account', label: 'Account' },
  { to: '/settings/integrations', label: 'Integrations' },
] as const

/** What every settings page shares: the tabs, and a header named after the open tab. */
export const Route = createFileRoute('/_authenticated/settings')({
  staticData: { crumb: 'Settings' },
  component: SettingsLayout,
})

function SettingsLayout() {
  const matchRoute = useMatchRoute()
  const activeTab = tabs.find(({ to }) => matchRoute({ to }))

  return (
    <>
      {/* Joined to the breadcrumb bar: as wide as the shell, with the same left edge. */}
      <div className="border-sidebar-border -mt-8 mb-8 mx-[calc(50%-50cqw)] border-b px-4 pt-1">
        <Tabs value={activeTab?.to ?? null}>
          <TabsList variant="line" aria-label="Settings pages" className="-ml-2">
            {tabs.map(({ to, label }) => (
              <TabsTrigger
                key={to}
                value={to}
                nativeButton={false}
                render={<Link to={to} activeOptions={{ includeSearch: false }} />}
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <PageHeader title={activeTab?.label ?? 'Settings'} />
      <Outlet />
    </>
  )
}
