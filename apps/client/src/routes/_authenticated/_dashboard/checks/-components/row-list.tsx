import { cn } from 'cn'
import { X } from 'lucide-react'

import { Button } from '@/components/ui/button'

/** For inputs and select triggers inside a `Row`: the row draws the borders, not the control. */
export const CELL_CLASS =
  'w-full rounded-none border-0 bg-transparent font-mono shadow-none focus-visible:ring-inset aria-invalid:ring-inset dark:bg-transparent'

/** A bordered table of editable rows, whose cells join up. */
export function RowList({ children }: React.PropsWithChildren) {
  return (
    <div className="border-input dark:bg-input/10 divide-y overflow-hidden rounded-md border [&_[data-slot=field-error]]:px-2.5 [&_[data-slot=field-error]]:pb-2 [&_[data-slot=field]]:gap-0">
      {children}
    </div>
  )
}

type RowProps = React.PropsWithChildren<{
  /** Column widths, from `sm` up. Cells stack below that. */
  className: string
  removeLabel: string
  onRemove: () => void
}>

export function Row({ className, removeLabel, onRemove, children }: RowProps) {
  return (
    <div className="flex divide-x">
      <div className={cn('grid min-w-0 flex-1 divide-y sm:divide-x sm:divide-y-0', className)}>
        {children}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="text-muted-foreground rounded-none focus-visible:ring-inset"
        aria-label={removeLabel}
        onClick={onRemove}
      >
        <X aria-hidden />
      </Button>
    </div>
  )
}
