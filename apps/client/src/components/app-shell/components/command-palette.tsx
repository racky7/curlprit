import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from '@tanstack/react-router'
import {
  Activity,
  Check,
  Globe,
  History,
  LogOut,
  Plug,
  Plus,
  Settings,
  UserRound,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useEffect } from 'react'

import { useTheme } from '@/components/theme-provider'
import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { useSignOut } from '@/hooks/use-sign-out'
import { checksQueryOptions } from '@/queries/checks'

import { themeOptions } from './theme-options'

interface PaletteCommand {
  id: string
  label: string
  icon: LucideIcon
  /** Muted text at the end of the row, which the search also matches. */
  detail?: string
  /** Marks the option in use, e.g. the current theme. */
  selected?: boolean
  run: () => void
}

interface PaletteGroup {
  value: string
  items: PaletteCommand[]
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Jump to a check or page, or run a command, from anywhere with ⌘K (Ctrl+K). */
export default function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onOpenChange])

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      {/* Unmounted while closed, so it always opens with an empty search. */}
      <PaletteContent onClose={() => onOpenChange(false)} />
    </CommandDialog>
  )
}

function PaletteContent({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const signOutMutation = useSignOut()
  const { checkId } = useParams({ strict: false })
  const { data: checks = [], status } = useQuery(checksQueryOptions())

  const groups: PaletteGroup[] = [
    {
      value: 'Checks',
      items: checks.map((check) => ({
        id: check.id,
        label: check.name,
        icon: Globe,
        detail: check.config.url,
        run: () => void navigate({ to: '/checks/$checkId', params: { checkId: check.id } }),
      })),
    },
    {
      value: 'This check',
      items: checkId
        ? [
            {
              id: 'check-overview',
              label: 'Overview',
              icon: Activity,
              run: () => void navigate({ to: '/checks/$checkId', params: { checkId } }),
            },
            {
              id: 'check-history',
              label: 'History',
              icon: History,
              run: () => void navigate({ to: '/checks/$checkId/history', params: { checkId } }),
            },
            {
              id: 'check-settings',
              label: 'Check settings',
              icon: Settings,
              run: () => void navigate({ to: '/checks/$checkId/settings', params: { checkId } }),
            },
          ]
        : [],
    },
    {
      value: 'Go to',
      items: [
        {
          id: 'dashboard',
          label: 'Dashboard',
          icon: Activity,
          run: () => void navigate({ to: '/' }),
        },
        {
          id: 'incidents',
          label: 'Incidents',
          icon: Zap,
          run: () => void navigate({ to: '/incidents' }),
        },
        {
          id: 'new-check',
          label: 'Create new check',
          icon: Plus,
          run: () => void navigate({ to: '/checks/new' }),
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: Settings,
          run: () => void navigate({ to: '/settings' }),
        },
        {
          id: 'account',
          label: 'Account',
          icon: UserRound,
          run: () => void navigate({ to: '/settings/account' }),
        },
        {
          id: 'integrations',
          label: 'Integrations',
          icon: Plug,
          run: () => void navigate({ to: '/settings/integrations' }),
        },
      ],
    },
    {
      value: 'Theme',
      items: themeOptions.map((option) => ({
        id: `theme-${option.value}`,
        label: `${option.label} theme`,
        icon: option.icon,
        selected: theme === option.value,
        run: () => setTheme(option.value),
      })),
    },
    {
      value: 'Account',
      items: [
        { id: 'sign-out', label: 'Sign out', icon: LogOut, run: () => signOutMutation.mutate() },
      ],
    },
  ]

  let emptyMessage = 'No results.'
  if (status === 'pending') emptyMessage = 'Loading your checks…'
  if (status === 'error') emptyMessage = 'Could not load your checks.'

  return (
    <>
      <Command
        items={groups.filter((group) => group.items.length > 0)}
        itemToStringValue={({ label, detail }) => (detail ? `${label} ${detail}` : label)}
      >
        <CommandInput placeholder="Search checks and commands…" aria-label="Search" />
        <CommandEmpty>{emptyMessage}</CommandEmpty>
        <CommandList>
          {(group: PaletteGroup) => (
            <CommandGroup key={group.value} items={group.items}>
              <CommandGroupLabel>{group.value}</CommandGroupLabel>
              <CommandCollection>
                {(command: PaletteCommand) => (
                  <CommandItem
                    key={command.id}
                    value={command}
                    onClick={() => {
                      onClose()
                      command.run()
                    }}
                  >
                    <command.icon aria-hidden />
                    <span className="truncate">{command.label}</span>
                    {command.detail && (
                      <span className="text-muted-foreground ml-auto max-w-1/2 truncate font-mono text-xs">
                        {command.detail}
                      </span>
                    )}
                    {command.selected && <Check className="ml-auto" aria-label="Current" />}
                  </CommandItem>
                )}
              </CommandCollection>
            </CommandGroup>
          )}
        </CommandList>
      </Command>
      <CommandFooter />
    </>
  )
}
