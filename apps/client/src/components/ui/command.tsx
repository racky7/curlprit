import { Autocomplete } from '@base-ui/react/autocomplete'
import { Dialog } from '@base-ui/react/dialog'
import { cn } from 'cn'
import { SearchIcon } from 'lucide-react'

import { Kbd } from './kbd'

interface CommandDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}

/** Dialog near the top of the screen that holds a `Command`. */
function CommandDialog({ open, onOpenChange, children }: CommandDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/10 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs" />
        <Dialog.Popup
          data-slot="command-dialog"
          className="fixed top-[12svh] left-1/2 z-50 flex w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-popover text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition duration-150 outline-none data-ending-style:scale-98 data-ending-style:opacity-0 data-starting-style:scale-98 data-starting-style:opacity-0"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface CommandProps<Item> {
  items: readonly { value: string; items: readonly Item[] }[]
  /** The text an item is matched on. */
  itemToStringValue: (item: Item) => string
  children: React.ReactNode
}

/** A list of grouped commands, filtered as you type and moved through with the arrow keys. */
function Command<Item>(props: CommandProps<Item>) {
  return (
    <Autocomplete.Root
      inline
      open
      autoHighlight="always"
      // Picking a command runs it. An autocomplete would also copy its text into the input.
      onValueChange={(_value, details) => {
        if (details.reason === 'item-press') details.cancel()
      }}
      {...props}
    />
  )
}

function CommandInput({ className, ...props }: Autocomplete.Input.Props) {
  return (
    <div className="flex items-center gap-2.5 border-b px-4">
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <Autocomplete.Input
        data-slot="command-input"
        className={cn(
          'h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm',
          className,
        )}
        {...props}
      />
    </div>
  )
}

function CommandList({ className, ...props }: Autocomplete.List.Props) {
  return (
    <Autocomplete.List
      data-slot="command-list"
      className={cn(
        'max-h-[min(24rem,55svh)] scroll-py-1.5 overflow-y-auto overscroll-contain p-1.5 empty:p-0',
        className,
      )}
      {...props}
    />
  )
}

function CommandEmpty({ className, ...props }: Autocomplete.Empty.Props) {
  return (
    <Autocomplete.Empty
      data-slot="command-empty"
      className={cn('py-8 text-center text-muted-foreground empty:hidden', className)}
      {...props}
    />
  )
}

function CommandGroup({ className, ...props }: Autocomplete.Group.Props) {
  return (
    <Autocomplete.Group
      data-slot="command-group"
      className={cn('not-first:mt-1', className)}
      {...props}
    />
  )
}

function CommandGroupLabel({ className, ...props }: Autocomplete.GroupLabel.Props) {
  return (
    <Autocomplete.GroupLabel
      data-slot="command-group-label"
      className={cn('px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground', className)}
      {...props}
    />
  )
}

const CommandCollection = Autocomplete.Collection

function CommandItem({ className, ...props }: Autocomplete.Item.Props) {
  return (
    <Autocomplete.Item
      data-slot="command-item"
      className={cn(
        'flex h-9 cursor-default items-center gap-2.5 rounded-md px-2 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

/** Key hints along the bottom, hidden on phones. */
function CommandFooter() {
  return (
    <div className="flex h-10 items-center gap-4 border-t px-4 text-xs text-muted-foreground max-sm:hidden">
      <span className="flex items-center gap-1.5">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd>
        Navigate
      </span>
      <span className="flex items-center gap-1.5">
        <Kbd>↵</Kbd>
        Select
      </span>
      <span className="ml-auto flex items-center gap-1.5">
        <Kbd>esc</Kbd>
        Close
      </span>
    </div>
  )
}

export {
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
}
