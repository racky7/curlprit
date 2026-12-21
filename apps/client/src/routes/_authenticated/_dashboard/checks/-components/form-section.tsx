import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'

type FormSectionProps = React.PropsWithChildren<{
  title: string
  description?: string
  /** Adds a row to the section's list. Shown below it, where the new row appears. */
  add?: { label: string; onClick: () => void }
}>

export function FormSection({ title, description, add, children }: FormSectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2>{title}</h2>
        {description && <p className="text-muted-foreground">{description}</p>}
      </div>
      {children}
      {add && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={add.onClick}
        >
          <Plus aria-hidden />
          {add.label}
        </Button>
      )}
    </section>
  )
}
