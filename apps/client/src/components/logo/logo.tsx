import { cn } from 'cn'
import type { ComponentProps } from 'react'

/**
 * The mark: a magnifying glass with a pulse line in the lens (monitoring + investigation).
 * Drawn on a 24px grid with 2px round strokes to match the lucide icons around it.
 * Keep public/favicon.svg in step with these paths.
 */
export function LogoMark({ className, ...props }: ComponentProps<'svg'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn('size-5 shrink-0', className)}
      {...props}
    >
      <circle cx="10" cy="10" r="7" />
      <path d="m21 21-5.05-5.05" />
      <path d="M5.5 10.5h2l1.5-3.5 2 6.5 1.5-3h2" />
    </svg>
  )
}

/** "curl" in full strength, "prit" muted: the name is the command plus the culprit. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-mono font-semibold tracking-tight', className)}>
      curl<span className="text-muted-foreground">prit</span>
    </span>
  )
}

const logoSizes = {
  md: { mark: 'size-5', text: 'text-base' },
  lg: { mark: 'size-7', text: 'text-xl' },
}

/** Mark + wordmark. Accessible name is "curlprit". */
export default function Logo({
  size = 'md',
  className,
}: {
  size?: keyof typeof logoSizes
  className?: string
}) {
  return (
    <span
      role="img"
      aria-label="curlprit"
      className={cn('inline-flex items-center gap-2', className)}
    >
      <LogoMark className={logoSizes[size].mark} />
      <Wordmark className={logoSizes[size].text} />
    </span>
  )
}
