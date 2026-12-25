import { Link } from '@tanstack/react-router'
import { ChevronsUpDown, LogOut, UserRound } from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SidebarMenuButton } from '@/components/ui/sidebar'
import { useSignOut } from '@/hooks/use-sign-out'
import type { Session } from '@/lib/auth-client'

import ThemeOptions from './theme-options'

function initials(nameOrEmail: string): string {
  const parts = nameOrEmail.split(/[\s@._-]+/).filter(Boolean)
  return (
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  )
}

type UserMenuProps = { user: Session['user'] }

export default function UserMenu({ user }: UserMenuProps) {
  const signOutMutation = useSignOut()
  const { name, email } = user
  const label = name || email

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SidebarMenuButton size="lg" tooltip={label} />}>
        <Avatar className="size-8 rounded-md">
          <AvatarFallback className="rounded-md text-xs">{initials(label)}</AvatarFallback>
        </Avatar>
        <div className="grid flex-1 text-left leading-tight">
          <span className="truncate font-medium">{label}</span>
          <span className="text-muted-foreground truncate text-xs">{email}</span>
        </div>
        <ChevronsUpDown className="ml-auto" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-(--anchor-width)">
        {/* Base UI labels belong to a group: the email labels the account items under it. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-muted-foreground truncate text-xs font-normal">
            {email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link to="/settings/account" />}>
            <UserRound aria-hidden />
            Account
          </DropdownMenuItem>
          <ThemeOptions />
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOutMutation.isPending}
          onClick={() => signOutMutation.mutate()}
        >
          <LogOut aria-hidden />
          {signOutMutation.isPending ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
